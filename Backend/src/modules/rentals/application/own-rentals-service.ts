import { rentalListQuery, type OwnRentalsStore } from '../domain/own-rentals.js';
import { quoteId } from '../domain/quote.js';
import { InvalidInputError } from '../../../common/errors/invalid-input.js';
export class OwnRentalsService {
  constructor(private readonly store: OwnRentalsStore) {}
  list(token: string, query: Record<string, unknown>) { return this.store.list(token, rentalListQuery(query)); }
  detail(token: string, id: unknown, query: Record<string, unknown>) {
    if (Object.keys(query).length) throw new InvalidInputError();
    return this.store.detail(token, quoteId(id));
  }
}
