import { quoteId, quoteInput, type QuoteStore } from '../domain/quote.js';
export class QuoteService {
  constructor(private readonly store: QuoteStore) {}
  create(accessToken: string, body: unknown) { return this.store.create(accessToken, quoteInput(body)); }
  read(accessToken: string, id: unknown) { return this.store.read(accessToken, quoteId(id)); }
  terms(accessToken: string, id: unknown) { return this.store.terms(accessToken, quoteId(id)); }
}
