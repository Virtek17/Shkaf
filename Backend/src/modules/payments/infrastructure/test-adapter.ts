import type { TestAdapter, PaymentMessage } from '../domain/test-payment.js';
export class SimulatedPaymentAdapter implements TestAdapter {
  async execute(input: Parameters<TestAdapter['execute']>[0]): Promise<PaymentMessage> {
    return { attemptId: input.attemptId, eventId: `test:${input.attemptId}:${input.scenario}`, outcome: input.scenario, amountMinor: input.amountMinor, currency: input.currency };
  }
}
