/** Public test payment result, independent of the persistence model.
 * Dates are serialized as ISO 8601 strings by HTTP and the local developer CLI.
 */
export type PaymentAttemptResult = {
  attemptId: string;
  rentalId: string;
  amountMinor: number;
  currency: 'RUB';
  createdAt: Date;
  testMode: true;
} & (
  | {
    status: 'pending' | 'unresolved';
    applicationState: 'none';
    acceptedAt: null;
    needsReview: boolean;
  }
  | {
    status: 'succeeded' | 'rejected';
    applicationState: 'applied';
    acceptedAt: Date;
    needsReview: boolean;
  }
  | {
    status: 'succeeded' | 'rejected';
    applicationState: 'late' | 'conflict';
    acceptedAt: Date;
    needsReview: true;
  }
);
