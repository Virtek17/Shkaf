import { InvalidInputError } from '../../../common/errors/invalid-input.js';
import { quoteId } from './quote.js';
export interface BookingInput { quoteId: string; acceptedTermsVersion: string; acceptedTerms: true; }
export interface BookingResponse { httpStatus: number; body: Record<string, unknown>; }
export interface BookingStore { create(token: string, key: string, input: BookingInput): Promise<BookingResponse>; }
export function bookingInput(value: unknown): BookingInput {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new InvalidInputError();
  const data = value as Record<string, unknown>;
  if (Object.keys(data).length !== 3 || Object.keys(data).some(key => !['quoteId', 'acceptedTermsVersion', 'acceptedTerms'].includes(key)) ||
      data.acceptedTerms !== true || typeof data.acceptedTermsVersion !== 'string' || !/^[a-zA-Z0-9._-]{1,80}$/.test(data.acceptedTermsVersion)) throw new InvalidInputError();
  return { quoteId: quoteId(data.quoteId), acceptedTermsVersion: data.acceptedTermsVersion, acceptedTerms: true };
}
