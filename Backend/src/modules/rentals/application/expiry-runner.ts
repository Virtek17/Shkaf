import type { ExpiryQueue } from '../domain/reservation-expiry.js';
export class ExpiryRunner {
  constructor(private readonly queue: ExpiryQueue, private readonly owner: string, private readonly report: (code: string) => void) {}
  async tick(continueWork: () => boolean = () => true) {
    for (let count = 0; count < 10 && continueWork(); count++) {
      const lease = await this.queue.claim(this.owner);
      if (!lease) return;
      try { await this.queue.process(lease); }
      catch { this.report('EXPIRY_TRANSACTION_FAILED'); await this.queue.fail(lease); }
    }
  }
}
