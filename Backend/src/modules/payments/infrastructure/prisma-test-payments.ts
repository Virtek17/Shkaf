import { createHash, randomUUID } from 'node:crypto';
import { OperationError } from '../../../common/errors/operation-error.js';
import type { DatabaseService } from '../../../database/database.service.js';
import { type AuthService, PrismaAuthTransaction } from '../../identity/index.js';
import { expiryClock, lockExpiryRental, paymentStarted, settlePaymentDeadline } from '../../rentals/index.js';
import type { PaymentAttemptResult } from '../application/payment-attempt-result.js';
import type { PaymentStore } from '../application/payment-service.js';
import type { TestPaymentConfig } from '../domain/test-payment.js';
import { paymentAttemptDto } from './payment-attempt-dto.js';

export class PrismaTestPayments implements PaymentStore {
  constructor(
    private readonly database: DatabaseService,
    private readonly auth: AuthService,
    private readonly config: TestPaymentConfig,
  ) {}

  private gate() {
    if (!this.config.enabled) throw new OperationError('TEST_PAYMENTS_DISABLED');
  }

  async start(token: string, rentalId: string, key: string): Promise<PaymentAttemptResult> {
    this.gate();
    const caller = await this.auth.current(token);
    await this.auth.limit('test-payment-start', caller.userId, 30, 60_000);
    const hash = createHash('sha256').update(JSON.stringify(['test-payment-start:v1', rentalId, 'test'])).digest('hex');
    const result = await this.database.getClient().$transaction(async tx => {
      const owner = await this.auth.authorize(new PrismaAuthTransaction(tx), token);
      const previous = await tx.paymentAttempt.findUnique({
        where: { userId_idempotencyKey: { userId: owner.userId, idempotencyKey: key } },
      });
      if (previous) {
        if (previous.requestHash !== hash) throw new OperationError('IDEMPOTENCY_CONFLICT');
        return paymentAttemptDto(previous);
      }
      const own = await tx.rental.findFirst({ where: { id: rentalId, userId: owner.userId }, select: { id: true } });
      if (!own) throw new OperationError('RENTAL_NOT_FOUND');

      const lockedRental = await lockExpiryRental(tx, rentalId);
      await tx.$queryRaw`SELECT id FROM payment_attempts WHERE rental_id=${rentalId}::uuid ORDER BY id FOR UPDATE`;
      await tx.$queryRaw`SELECT id FROM rental_jobs WHERE rental_id=${rentalId}::uuid ORDER BY id FOR UPDATE`;
      const now = await expiryClock(tx);
      const rental = await settlePaymentDeadline(tx, lockedRental, now);
      if (rental.status === 'expired') return { failure: 'RESERVATION_EXPIRED' as const };
      if (rental.status !== 'reserved') return { failure: 'INVALID_RENTAL_STATE' as const };
      const blocked = await tx.paymentAttempt.findFirst({ where: {
        rentalId, OR: [{ status: { in: ['pending', 'unresolved', 'succeeded'] } }, { needsReview: true }],
      } });
      if (blocked) return { failure: 'PAYMENT_PENDING' as const };
      if (!['none', 'rejected'].includes(rental.paymentState)) return { failure: 'INVALID_RENTAL_STATE' as const };

      const id = randomUUID();
      await paymentStarted(tx, rental, id, now);
      const attempt = await tx.paymentAttempt.create({ data: {
        id, rentalId, userId: owner.userId, idempotencyKey: key, requestHash: hash,
        amountMinor: rental.amountMinor, currency: rental.currency, createdAt: now, updatedAt: now,
      } });
      // Persist the job atomically with the attempt, before any adapter can run.
      await tx.paymentDispatchJob.create({ data: {
        attemptId: id, scenario: this.config.scenario, maxAttempts: 5, runAt: now, createdAt: now, updatedAt: now,
      } });
      return paymentAttemptDto(attempt);
    }, { timeout: 15_000 });
    if ('failure' in result) throw new OperationError(result.failure);
    return result;
  }

  async read(token: string, id: string): Promise<PaymentAttemptResult> {
    this.gate();
    return this.database.getClient().$transaction(async tx => {
      const owner = await this.auth.authorize(new PrismaAuthTransaction(tx), token);
      const attempt = await tx.paymentAttempt.findFirst({ where: { id, userId: owner.userId } });
      if (!attempt) throw new OperationError('PAYMENT_NOT_FOUND');
      return paymentAttemptDto(attempt);
    });
  }
}
