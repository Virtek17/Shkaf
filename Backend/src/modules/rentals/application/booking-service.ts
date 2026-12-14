import { bookingInput, type BookingStore } from '../domain/booking.js';
import { quoteId } from '../domain/quote.js';
export class BookingService {
  constructor(private readonly store: BookingStore) {}
  create(token: string, key: unknown, body: unknown) { return this.store.create(token, quoteId(key), bookingInput(body)); }
}
