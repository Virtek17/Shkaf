import { OperationError } from '../../../common/errors/operation-error.js';
import type { DatabaseService } from '../../../database/database.service.js';
import { expiryClock } from '../../rentals/index.js';
import type { DeliveryLease, DeliveryStatus, PaymentQueue } from '../application/payment-queue.js';
import type { PaymentDelivery } from '../domain/test-payment.js';

const leaseMs = 30_000;

export class PrismaPaymentQueue implements PaymentQueue {
  constructor(private readonly database: DatabaseService, private readonly enabled: boolean) {}

  private client() {
    if (!this.enabled) throw new OperationError('TEST_PAYMENTS_DISABLED');
    return this.database.getClient();
  }

  async claim(owner: string): Promise<DeliveryLease | null> {
    return this.client().$transaction(async tx => {
      const [row] = await tx.$queryRaw<{ id: string }[]>`
        SELECT id FROM payment_dispatch_jobs
        WHERE run_at <= clock_timestamp()
          AND (status = 'pending' OR (status = 'running' AND locked_until <= clock_timestamp()))
        ORDER BY run_at, id LIMIT 1 FOR UPDATE SKIP LOCKED`;
      if (!row) return null;
      const job = await tx.paymentDispatchJob.findUniqueOrThrow({ where: { id: row.id } });
      const now = await expiryClock(tx);
      if (job.attempts >= job.maxAttempts) {
        await tx.paymentDispatchJob.update({ where: { id: job.id }, data: {
          status: 'failed', finishedAt: now, updatedAt: now, leaseOwner: null,
          lockedUntil: null, lastErrorCode: 'ATTEMPTS_EXHAUSTED',
        } });
        return null;
      }
      const next = await tx.paymentDispatchJob.update({ where: { id: job.id }, data: {
        status: 'running', attempts: job.attempts + 1, leaseToken: job.leaseToken + 1,
        leaseOwner: owner, lockedUntil: new Date(+now + leaseMs), updatedAt: now,
      } });
      return { id: next.id, owner, token: next.leaseToken };
    });
  }

  async load(lease: DeliveryLease): Promise<PaymentDelivery | null> {
    const [delivery] = await this.client().$queryRaw<PaymentDelivery[]>`
      SELECT j.attempt_id AS "attemptId", j.scenario::text AS scenario,
             a.amount_minor AS "amountMinor", a.currency
      FROM payment_dispatch_jobs j JOIN payment_attempts a ON a.id = j.attempt_id
      WHERE j.id = ${lease.id}::uuid AND j.status = 'running'
        AND j.lease_owner = ${lease.owner}::uuid AND j.lease_token = ${lease.token}
        AND j.locked_until > clock_timestamp()`;
    return delivery ?? null;
  }

  async complete(lease: DeliveryLease, result: DeliveryStatus): Promise<void> {
    await this.client().$transaction(async tx => {
      await tx.$queryRaw`SELECT id FROM payment_dispatch_jobs WHERE id = ${lease.id}::uuid FOR UPDATE`;
      const job = await tx.paymentDispatchJob.findUniqueOrThrow({ where: { id: lease.id } });
      const now = await expiryClock(tx);
      if (job.status !== 'running' || job.leaseOwner !== lease.owner || job.leaseToken !== lease.token ||
          !job.lockedUntil || now >= job.lockedUntil) return;

      const failed = result === 'failed';
      const retry = failed && job.attempts < job.maxAttempts;
      const saved = !failed && await tx.paymentResult.findFirst({
        where: { attemptId: job.attemptId, isCanonical: true }, select: { id: true },
      });
      await tx.paymentDispatchJob.update({ where: { id: job.id }, data: {
        status: retry ? 'pending' : saved ? 'succeeded' : 'failed',
        leaseOwner: null, lockedUntil: null, updatedAt: now, finishedAt: retry ? null : now,
        ...(retry ? { runAt: new Date(+now + Math.min(30_000, 1000 * 2 ** (job.attempts - 1))) } : {}),
        lastErrorCode: failed ? 'PAYMENT_DISPATCH_FAILED' : saved ? null : 'PAYMENT_RESULT_CONFLICT',
      } });
    });
  }
}
