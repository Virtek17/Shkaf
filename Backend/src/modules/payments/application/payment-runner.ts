import type { PaymentMessage, TestAdapter } from '../domain/test-payment.js';
import type { DeliveryStatus, PaymentQueue } from './payment-queue.js';

const batchSize = 10;

export class PaymentRunner {
  constructor(
    private readonly queue: PaymentQueue,
    private readonly adapter: TestAdapter,
    private readonly accept: (message: PaymentMessage) => Promise<void>,
    private readonly report: (code: 'PAYMENT_DISPATCH_FAILED') => void,
  ) {}

  async tick(owner: string, continueWork: () => boolean = () => true): Promise<void> {
    for (let count = 0; count < batchSize && continueWork(); count++) {
      const lease = await this.queue.claim(owner);
      if (!lease) return;

      let status: DeliveryStatus;
      try {
        const delivery = await this.queue.load(lease);
        if (!delivery) continue;
        // No queue transaction is held across the adapter call. Even a late result
        // must be recorded and deduplicated before attempting to finish the lease.
        const message = await this.adapter.execute(delivery);
        await this.accept(message);
        status = 'delivered';
      } catch {
        this.report('PAYMENT_DISPATCH_FAILED');
        status = 'failed';
      }
      // If this write fails, lease recovery will replay the same immutable delivery.
      await this.queue.complete(lease, status);
    }
  }
}
