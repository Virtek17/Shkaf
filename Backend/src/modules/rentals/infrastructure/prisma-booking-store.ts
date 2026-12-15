import type { DatabaseService } from '../../../database/database.service.js';
import type { AuthService } from '../../identity/index.js';
import { PrismaAuthTransaction } from '../../identity/index.js';
import type { RentalTerms } from '../../policies/index.js';
import type { BookingReply, BookingStore, BookingTransaction } from '../application/booking-ports.js';
import { PrismaBookingTransaction } from './prisma-booking-transaction.js';
import { reconcileExpiredItem } from './reservation-expiry.js';

function retryable(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const data = error as { code?: string; meta?: { code?: string; driverAdapterError?: { cause?: { originalCode?: string } } } };
  return data.code === 'P2034' || ['40P01', '40001'].includes(data.meta?.code ?? data.meta?.driverAdapterError?.cause?.originalCode ?? '');
}

export class PrismaBookingStore implements BookingStore {
  constructor(
    private readonly database: DatabaseService,
    private readonly auth: AuthService,
    private readonly terms: Readonly<RentalTerms> | null,
  ) {}

  async reconcile(token: string, quoteId: string): Promise<void> {
    const caller = await this.auth.current(token);
    const quote = await this.database.getClient().rentalQuote.findFirst({
      where: { id: quoteId, userId: caller.userId },
      select: { inventoryItemId: true },
    });
    if (quote) await reconcileExpiredItem(this.database, quote.inventoryItemId);
  }

  async transaction(token: string, work: (tx: BookingTransaction) => Promise<BookingReply>): Promise<BookingReply> {
    for (let attempt = 1; ; attempt++) {
      try {
        return await this.database.getClient().$transaction(async tx => {
          // Lock the user before reading the idempotency key on every attempt.
          const principal = await this.auth.authorize(new PrismaAuthTransaction(tx), token);
          return work(new PrismaBookingTransaction(tx, principal.userId, this.terms));
        }, { timeout: 15000 });
      } catch (error) {
        if (attempt >= 3 || !retryable(error)) throw error;
      }
    }
  }
}
