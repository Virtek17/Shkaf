import type { PaymentAttempt } from '../../../generated/prisma/client.js';
import type { PaymentAttemptResult } from '../application/payment-attempt-result.js';

export function paymentAttemptDto(attempt: PaymentAttempt): PaymentAttemptResult {
  const { status, applicationState, needsReview, acceptedAt, currency } = attempt;
  if (currency !== 'RUB') throw new Error('PAYMENT_ATTEMPT_CURRENCY_MISMATCH');

  const common = {
    attemptId: attempt.id,
    rentalId: attempt.rentalId,
    amountMinor: attempt.amountMinor,
    currency,
    createdAt: attempt.createdAt,
    testMode: true,
  } as const;

  // Prisma types the enums and the nullable date independently. Narrow them
  // together according to the existing PostgreSQL attempt constraints.
  if (status === 'pending' || status === 'unresolved') {
    if (applicationState === 'none' && acceptedAt === null) {
      return { ...common, status, applicationState, needsReview, acceptedAt };
    }
  } else if (acceptedAt !== null) {
    if (applicationState === 'applied') {
      return { ...common, status, applicationState, needsReview, acceptedAt };
    }
    if ((applicationState === 'late' || applicationState === 'conflict') && needsReview) {
      return { ...common, status, applicationState, needsReview, acceptedAt };
    }
  }

  throw new Error('PAYMENT_ATTEMPT_STATE_MISMATCH');
}
