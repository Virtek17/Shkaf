import type { PaymentStore, PaymentService } from '../src/modules/payments/application/payment-service.js';
import type { PaymentController } from '../src/modules/payments/controllers/payment.controller.js';
import type { paymentAttemptDto } from '../src/modules/payments/infrastructure/payment-attempt-dto.js';
import type { PrismaTestPayments } from '../src/modules/payments/infrastructure/prisma-test-payments.js';
import type { PrismaPaymentResults } from '../src/modules/payments/infrastructure/prisma-payment-results.js';

type Expected = {
  attemptId: string;
  rentalId: string;
  amountMinor: number;
  currency: 'RUB';
  createdAt: Date;
  testMode: true;
} & (
  | { status: 'pending' | 'unresolved'; applicationState: 'none'; acceptedAt: null; needsReview: boolean }
  | { status: 'succeeded' | 'rejected'; applicationState: 'applied'; acceptedAt: Date; needsReview: boolean }
  | { status: 'succeeded' | 'rejected'; applicationState: 'late' | 'conflict'; acceptedAt: Date; needsReview: true }
);

type Equal<A, B> = (<T>() => T extends A ? 1 : 2) extends (<T>() => T extends B ? 1 : 2)
  ? (<T>() => T extends B ? 1 : 2) extends (<T>() => T extends A ? 1 : 2) ? true : false
  : false;
type Assert<T extends true> = T;

// Each actual entry point must expose the same precise contract, including literals
// and the relation between the attempt state and the accepted result.
export type PaymentContractAssertions = [
  Assert<Equal<Awaited<ReturnType<PaymentStore['start']>>, Expected>>,
  Assert<Equal<Awaited<ReturnType<PaymentStore['read']>>, Expected>>,
  Assert<Equal<Awaited<ReturnType<PaymentService['start']>>, Expected>>,
  Assert<Equal<Awaited<ReturnType<PaymentService['read']>>, Expected>>,
  Assert<Equal<Awaited<ReturnType<PaymentController['start']>>, Expected>>,
  Assert<Equal<Awaited<ReturnType<PaymentController['read']>>, Expected>>,
  Assert<Equal<Awaited<ReturnType<PrismaTestPayments['start']>>, Expected>>,
  Assert<Equal<Awaited<ReturnType<PrismaTestPayments['read']>>, Expected>>,
  Assert<Equal<Awaited<ReturnType<PrismaPaymentResults['accept']>>, Expected>>,
  Assert<Equal<ReturnType<typeof paymentAttemptDto>, Expected>>,
];
