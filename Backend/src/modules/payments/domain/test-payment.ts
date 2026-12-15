export type TestOutcome = 'success' | 'rejected' | 'unknown';
export interface PaymentMessage { attemptId: string; eventId: string; outcome: TestOutcome; amountMinor: number; currency: string; }
export interface PaymentDelivery {
  attemptId: string;
  scenario: TestOutcome;
  amountMinor: number;
  currency: string;
}
export interface TestAdapter { execute(input: PaymentDelivery): Promise<PaymentMessage>; }
export interface TestPaymentConfig { enabled: boolean; scenario: TestOutcome; }

export function classifyTestPayment(
  attempt: { status: string; needsReview: boolean; amountMinor: number; currency: string },
  rental: { status: string; reservationExpiresAt: Date }, message: PaymentMessage, now: Date, reusedEvent: boolean,
): 'conflict' | 'observed' | 'unknown' | 'applied' | 'late' {
  const terminal = ['succeeded','rejected'].includes(attempt.status);
  const opposite = terminal && message.outcome !== 'unknown' && (attempt.status === 'succeeded' ? message.outcome !== 'success' : message.outcome !== 'rejected');
  if (reusedEvent || opposite || message.amountMinor !== attempt.amountMinor || message.currency !== attempt.currency) return 'conflict';
  if (terminal) return 'observed';
  if (message.outcome === 'unknown') return 'unknown';
  return rental.status === 'reserved' && now < rental.reservationExpiresAt && !attempt.needsReview ? 'applied' : 'late';
}
