import { createHash } from 'node:crypto';
import { OperationError } from '../../../common/errors/operation-error.js';
import { bookingInput, checkBookingConsent, reservationWindow, type ReservationWindow } from '../domain/booking.js';
import { checkQuoteSource, quoteId } from '../domain/quote.js';
import type { BookingPresenter, BookingRefusal, BookingReply, BookingStore, LockedQuote } from './booking-ports.js';

// Only known business decisions are replayable. Transient and unexpected errors must roll back.
function refusalCode(error: unknown): BookingRefusal {
  if (error instanceof OperationError) {
    switch (error.code) {
      case 'TARIFF_UNAVAILABLE': return 'QUOTE_STALE';
      case 'QUOTE_NOT_FOUND':
      case 'QUOTE_CONSUMED':
      case 'QUOTE_EXPIRED':
      case 'TERMS_MISMATCH':
      case 'QUOTE_STALE':
      case 'PRODUCT_NOT_FOUND':
      case 'ITEM_UNAVAILABLE':
        return error.code;
    }
  }
  throw error;
}

export class BookingService {
  constructor(private readonly store: BookingStore, private readonly presenter: BookingPresenter) {}

  async create(token: string, rawKey: unknown, body: unknown): Promise<BookingReply> {
    const key = quoteId(rawKey);
    const input = bookingInput(body);
    const hash = createHash('sha256')
      .update(JSON.stringify(['create_rental', input.quoteId, input.acceptedTermsVersion, input.acceptedTerms]))
      .digest('hex');
    await this.store.reconcile(token, input.quoteId);

    return this.store.transaction(token, async tx => {
      const previous = await tx.previous(key);
      if (previous) {
        if (previous.hash !== hash) throw new OperationError('IDEMPOTENCY_CONFLICT');
        return previous.reply;
      }

      const requestId = await tx.begin(key, hash);
      let locked: LockedQuote | null;
      let window: ReservationWindow;
      try {
        locked = await tx.lockQuote(input.quoteId);
        if (!locked) throw new OperationError('QUOTE_NOT_FOUND');
        checkBookingConsent(locked.quote, locked.consumed, input.acceptedTermsVersion, await tx.now());
        checkQuoteSource(locked.quote, await locked.currentSource());
        // Waiting for inventory and tariff locks can consume the rest of the quote's lifetime.
        window = reservationWindow(locked.quote, await tx.now());
      } catch (error) {
        const reply = this.presenter.rejected(refusalCode(error));
        await tx.complete(requestId, reply, null);
        return reply;
      }

      // No write failure may be converted into a stored business rejection.
      const reservation = await locked.reserve(requestId, window);
      const reply = this.presenter.created(reservation);
      await tx.complete(requestId, reply, reservation.rentalId);
      return reply;
    });
  }
}
