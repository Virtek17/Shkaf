import { InvalidInputError } from '../../../common/errors/invalid-input.js';
export const periodMinutes = { hour: 60, 'three-hours': 180, day: 1440 } as const;
export type PeriodCode = keyof typeof periodMinutes;
export interface QuoteInput { inventoryItemId: string; periodCode: PeriodCode; }
export interface QuoteResult {
  quoteId: string; inventoryItemId: string; pickupPointId: string; periodCode: PeriodCode;
  durationMinutes: number; amountMinor: number; currency: string; termsVersion: string; termsHash: string;
  termsUrl: string; termsMode: 'test'; serverTime: Date; expiresAt: Date;
}
export interface QuoteTermsResult { version: string; hash: string; text: string; mode: 'test'; }
export interface QuoteStore {
  create(accessToken: string, input: QuoteInput): Promise<QuoteResult>;
  read(accessToken: string, quoteId: string): Promise<QuoteResult>;
  terms(accessToken: string, quoteId: string): Promise<QuoteTermsResult>;
}
export function quoteId(value: unknown): string {
  if (typeof value !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value)) throw new InvalidInputError();
  return value.toLowerCase();
}
export function quoteInput(value: unknown): QuoteInput {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new InvalidInputError();
  const data = value as Record<string, unknown>;
  if (Object.keys(data).length !== 2 || Object.keys(data).some(key => !['inventoryItemId', 'periodCode'].includes(key)) ||
    typeof data.periodCode !== 'string' || !Object.hasOwn(periodMinutes, data.periodCode)) throw new InvalidInputError();
  return { inventoryItemId: quoteId(data.inventoryItemId), periodCode: data.periodCode as PeriodCode };
}
