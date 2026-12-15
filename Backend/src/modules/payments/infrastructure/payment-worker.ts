import { Logger } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import type { PaymentRunner } from '../application/payment-runner.js';

export class PaymentWorker {
  private readonly owner = randomUUID();
  private readonly logger = new Logger(PaymentWorker.name);
  private timer?: ReturnType<typeof setTimeout>;
  private active?: Promise<void>;
  private stopped = true;

  constructor(
    private readonly runner: Pick<PaymentRunner, 'tick'>,
    private readonly enabled: boolean,
  ) {}

  start() {
    if (!this.enabled || !this.stopped || this.active) return;
    this.stopped = false;
    this.schedule(0);
  }

  private schedule(delay: number) {
    if (this.stopped) return;
    this.timer = setTimeout(() => {
      this.active = this.runner.tick(this.owner, () => !this.stopped)
        .catch(() => { this.logger.error('PAYMENT_QUEUE_UNAVAILABLE'); })
        .finally(() => {
          this.active = undefined;
          this.schedule(1000);
        });
    }, delay);
  }

  async stop() {
    this.stopped = true;
    if (this.timer) clearTimeout(this.timer);
    await this.active;
  }
}
