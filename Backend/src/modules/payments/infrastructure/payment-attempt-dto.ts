import type { PaymentAttempt } from '../../../generated/prisma/client.js';

export function paymentAttemptDto(attempt: PaymentAttempt) {
  return {
    attemptId: attempt.id,
    rentalId: attempt.rentalId,
    status: attempt.status,
    applicationState: attempt.applicationState,
    needsReview: attempt.needsReview,
    amountMinor: attempt.amountMinor,
    currency: attempt.currency,
    createdAt: attempt.createdAt,
    acceptedAt: attempt.acceptedAt,
    testMode: true,
  };
}
