import { InvalidInputError } from '../../../common/errors/invalid-input.js';
import type { PaymentAttemptResult } from './payment-attempt-result.js';

export function paymentId(value: unknown): string {
  if (typeof value !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value)) {
    throw new InvalidInputError();
  }
  return value.toLowerCase();
}

export interface PaymentStore {
  start(token: string, rentalId: string, key: string): Promise<PaymentAttemptResult>;
  read(token: string, id: string): Promise<PaymentAttemptResult>;
}

export class PaymentService {
  constructor(private readonly store: PaymentStore) {}

  start(token: string, id: unknown, key: unknown, body: unknown, query: object): Promise<PaymentAttemptResult> {
    if (!body || typeof body !== 'object' || Array.isArray(body) || Object.keys(body).length || Object.keys(query).length) {
      throw new InvalidInputError();
    }
    return this.store.start(token, paymentId(id), paymentId(key));
  }

  read(token: string, id: unknown, query: object): Promise<PaymentAttemptResult> {
    if (Object.keys(query).length) throw new InvalidInputError();
    return this.store.read(token, paymentId(id));
  }
}
