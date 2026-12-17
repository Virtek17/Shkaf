import { createHash, randomUUID } from 'node:crypto';
import { OperationError } from '../../../common/errors/operation-error.js';
import type { DatabaseService } from '../../../database/database.service.js';
import { expiryClock, lockExpiryRental, paymentApplied, paymentConflict, settlePaymentDeadline } from '../../rentals/index.js';
import type { PaymentAttemptResult } from '../application/payment-attempt-result.js';
import { classifyTestPayment, type PaymentMessage } from '../domain/test-payment.js';
import { paymentAttemptDto } from './payment-attempt-dto.js';

export class PrismaPaymentResults {
  constructor(private readonly database: DatabaseService, private readonly enabled: boolean) {}

  async accept(message: PaymentMessage): Promise<PaymentAttemptResult> {
    if (!this.enabled) throw new OperationError('TEST_PAYMENTS_DISABLED');
    const { attemptId, eventId, outcome, amountMinor, currency } = message;
    const payloadHash = createHash('sha256')
      .update(JSON.stringify([1, attemptId, eventId, outcome, amountMinor, currency]))
      .digest('hex');

    return this.database.getClient().$transaction(async tx => {
      // Serialize the event identity before acquiring rental and attempt locks.
      const eventKey = `test-payment-event:${eventId}`;
      await tx.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock(hashtextextended(${eventKey},0))`;
      const initial = await tx.paymentAttempt.findUnique({ where: { id: attemptId } });
      if (!initial) throw new OperationError('PAYMENT_NOT_FOUND');
      const lockedRental = await lockExpiryRental(tx, initial.rentalId);
      await tx.$queryRaw`SELECT id FROM payment_attempts WHERE id=${attemptId}::uuid FOR UPDATE`;
      let attempt = await tx.paymentAttempt.findUniqueOrThrow({ where: { id: attemptId } });

      const repeated = await tx.paymentResult.findUnique({
        where: { adapter_eventId_payloadHash: { adapter: 'test', eventId, payloadHash } },
      });
      if (repeated) return paymentAttemptDto(attempt);
      const canonical = await tx.paymentResult.findFirst({ where: { adapter: 'test', eventId, isCanonical: true } });

      await tx.$queryRaw`SELECT id FROM rental_jobs WHERE rental_id=${lockedRental.id}::uuid ORDER BY id FOR UPDATE`;
      const now = await expiryClock(tx);
      const rental = await settlePaymentDeadline(tx, lockedRental, now);
      const decision = classifyTestPayment(attempt, rental, message, now, !!canonical);
      const disposition = decision === 'unknown' ? 'observed' : decision;
      const id = randomUUID();
      let appliedVersion: number | null = null;

      if (decision === 'conflict') {
        if (!attempt.needsReview) {
          attempt = await tx.paymentAttempt.update({
            where: { id: attemptId },
            data: { needsReview: true, version: attempt.version + 1, updatedAt: now },
          });
        }
        await paymentConflict(tx, rental, now);
      } else if (decision === 'unknown' && attempt.status !== 'unresolved') {
        attempt = await tx.paymentAttempt.update({
          where: { id: attemptId },
          data: { status: 'unresolved', version: attempt.version + 1, updatedAt: now },
        });
      } else if (decision === 'applied' || decision === 'late') {
        attempt = await tx.paymentAttempt.update({
          where: { id: attemptId },
          data: {
            status: outcome === 'success' ? 'succeeded' : 'rejected',
            applicationState: decision, needsReview: decision === 'late' || attempt.needsReview,
            acceptedAt: now, version: attempt.version + 1, updatedAt: now,
          },
        });
        if (decision === 'applied') {
          const next = await paymentApplied(tx, rental, id, outcome as 'success' | 'rejected', now);
          appliedVersion = next.version;
        }
      }

      await tx.paymentResult.create({ data: {
        id, attemptId, adapter: 'test', eventId, payloadHash, outcome, amountMinor, currency,
        isCanonical: !canonical, disposition,
        reasonCode: decision === 'conflict' ? 'PAYMENT_MESSAGE_CONFLICT' :
          decision === 'late' ? 'LATE_PAYMENT_RESULT' : null,
        receivedAt: now, appliedAt: decision === 'applied' ? now : null, appliedRentalVersion: appliedVersion,
      } });
      return paymentAttemptDto(attempt);
    }, { timeout: 15_000 });
  }
}
