import { createHmac, timingSafeEqual } from 'node:crypto';
import { InvalidInputError } from '../../../common/errors/invalid-input.js';
import { OperationError } from '../../../common/errors/operation-error.js';
import { quoteId } from '../domain/quote.js';
import type { RentalFilter } from '../domain/own-rentals.js';
export class RentalCursor {
  constructor(private readonly secret: string) {}
  private signature(payload: string, userId: string, filter: RentalFilter) {
    if (this.secret.length < 32) throw new OperationError('SERVICE_UNAVAILABLE');
    return createHmac('sha256', this.secret).update(JSON.stringify(['rental-cursor:v1', userId, filter, payload])).digest('base64url');
  }
  encode(position: { reservedAt: Date; id: string }, userId: string, filter: RentalFilter) {
    const payload = Buffer.from(JSON.stringify({ v: 1, at: position.reservedAt.toISOString(), id: position.id })).toString('base64url');
    return payload + '.' + this.signature(payload, userId, filter);
  }
  decode(value: string, userId: string, filter: RentalFilter): { reservedAt: Date; id: string } {
    if (!/^[A-Za-z0-9_-]{1,400}\.[A-Za-z0-9_-]{43}$/.test(value)) throw new InvalidInputError();
    const [payload, signature] = value.split('.'); const expected = this.signature(payload, userId, filter);
    if (!timingSafeEqual(Buffer.from(signature), Buffer.from(expected))) throw new InvalidInputError();
    try {
      const decoded = Buffer.from(payload, 'base64url');
      if (decoded.toString('base64url') !== payload) throw new InvalidInputError();
      const data = JSON.parse(decoded.toString('utf8'));
      if (!data || Object.keys(data).sort().join(',') !== 'at,id,v' || data.v !== 1 || typeof data.at !== 'string') throw new InvalidInputError();
      const reservedAt = new Date(data.at);
      if (!Number.isFinite(+reservedAt) || reservedAt.toISOString() !== data.at) throw new InvalidInputError();
      return { reservedAt, id: quoteId(data.id) };
    } catch { throw new InvalidInputError(); }
  }
}
