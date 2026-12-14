import { Logger } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { ExpiryRunner } from '../application/expiry-runner.js';
import type { ExpiryQueue } from '../domain/reservation-expiry.js';
export class ReservationWorker {
  private readonly logger = new Logger(ReservationWorker.name);
  private readonly runner: ExpiryRunner;
  private active?: Promise<void>;
  private timer?: ReturnType<typeof setTimeout>;
  private stopped = true;
  constructor(queue: ExpiryQueue) { this.runner = new ExpiryRunner(queue, randomUUID(), code => this.logger.error(code)); }
  start() { if (!this.stopped || this.active) return; this.stopped = false; this.schedule(0); }
  private schedule(delay: number) {
    if (this.stopped) return;
    this.timer = setTimeout(() => {
      this.active = this.runner.tick(() => !this.stopped).catch(() => { this.logger.error('EXPIRY_QUEUE_UNAVAILABLE'); }).finally(() => { this.active = undefined; this.schedule(1000); });
    }, delay);
  }
  async stop() { this.stopped = true; if (this.timer) clearTimeout(this.timer); await this.active; }
}
