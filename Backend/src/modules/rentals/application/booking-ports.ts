import type { Reservation, ReservationWindow } from '../domain/booking.js';
import type { QuoteSourceVersion, QuoteVersion } from '../domain/quote.js';

export type BookingRefusal = 'QUOTE_NOT_FOUND' | 'QUOTE_CONSUMED' | 'QUOTE_EXPIRED' |
  'TERMS_MISMATCH' | 'QUOTE_STALE' | 'PRODUCT_NOT_FOUND' | 'ITEM_UNAVAILABLE';

// Persist the exact reply in the same commit as the reservation, including rejections.
export interface BookingReply {
  httpStatus: number;
  body: Record<string, string | number | null>;
}

export interface BookingPresenter {
  created(reservation: Reservation): BookingReply;
  rejected(code: BookingRefusal): BookingReply;
}

// The locked quote and its persistence operations live only inside the transaction.
export interface LockedQuote {
  readonly quote: QuoteVersion;
  readonly consumed: boolean;
  currentSource(): Promise<QuoteSourceVersion>;
  reserve(requestId: string, window: ReservationWindow): Promise<Reservation>;
}

export interface BookingTransaction {
  now(): Promise<Date>;
  previous(key: string): Promise<{ hash: string; reply: BookingReply } | null>;
  begin(key: string, hash: string): Promise<string>;
  lockQuote(id: string): Promise<LockedQuote | null>;
  complete(requestId: string, reply: BookingReply, rentalId: string | null): Promise<void>;
}

export interface BookingStore {
  reconcile(token: string, quoteId: string): Promise<void>;
  transaction(token: string, work: (tx: BookingTransaction) => Promise<BookingReply>): Promise<BookingReply>;
}
