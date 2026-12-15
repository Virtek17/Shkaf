import { InvalidInputError } from '../../../common/errors/invalid-input.js';
import { OperationError } from '../../../common/errors/operation-error.js';
import { checkQuoteDeadline, quoteId, type PeriodCode, type QuoteVersion } from './quote.js';

export interface BookingInput { quoteId: string; acceptedTermsVersion: string; acceptedTerms: true; }

export interface ReservationWindow {
  reservedAt: Date;
  reservationExpiresAt: Date;
}

export interface Reservation extends ReservationWindow {
  rentalId: string;
  inventoryItemId: string;
  pickupPointId: string;
  periodCode: PeriodCode;
  durationMinutes: number;
  amountMinor: number;
  currency: string;
  termsVersion: string;
}

const reservationDurationMs = 5 * 60 * 1000;

export function checkBookingConsent(quote: QuoteVersion, consumed: boolean, version: string, now: Date) {
  if (consumed) throw new OperationError('QUOTE_CONSUMED');
  checkQuoteDeadline(quote, now);
  if (version !== quote.termsVersion) throw new OperationError('TERMS_MISMATCH');
}

export function reservationWindow(quote: QuoteVersion, now: Date): ReservationWindow {
  checkQuoteDeadline(quote, now);
  return { reservedAt: now, reservationExpiresAt: new Date(now.getTime() + reservationDurationMs) };
}

export function bookingInput(value: unknown): BookingInput {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new InvalidInputError();
  const data = value as Record<string, unknown>;
  if (Object.keys(data).length !== 3 || Object.keys(data).some(key => !['quoteId', 'acceptedTermsVersion', 'acceptedTerms'].includes(key)) ||
      data.acceptedTerms !== true || typeof data.acceptedTermsVersion !== 'string' || !/^[a-zA-Z0-9._-]{1,80}$/.test(data.acceptedTermsVersion)) throw new InvalidInputError();
  return { quoteId: quoteId(data.quoteId), acceptedTermsVersion: data.acceptedTermsVersion, acceptedTerms: true };
}
