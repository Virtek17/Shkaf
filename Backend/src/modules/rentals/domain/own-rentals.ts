import { InvalidInputError } from '../../../common/errors/invalid-input.js';
export type RentalFilter = 'active' | 'history' | 'all';
export interface RentalListQuery { filter: RentalFilter; limit: number; cursor?: string; }
export type RentalStatus = 'reserved' | 'waiting_pickup' | 'opening_pickup' | 'inspecting' | 'active' | 'opening_return' | 'return_open' | 'checking_return' | 'review' | 'expired' | 'cancelled' | 'completed';
export interface RentalSnapshot {
  version: 1;
  inventoryItem: { id: string; productId: string; displayCode: string; name: string; description: string; conditionLabel: string; conditionDetails: string | null };
  kit: { name: string; quantity: number; position: number }[];
  pickupPoint: { id: string; name: string; address: string };
  cell: { id: string; number: string };
  tariff: { id: string; revision: number; periodCode: string; durationMinutes: number; amountMinor: number; currency: string };
  terms: { version: string; hash: string; text: string };
}
export interface RentalSummary {
  rentalId: string; status: RentalStatus; version: number; paymentState: 'none' | 'unresolved' | 'confirmed' | 'rejected';
  inventoryItemId: string; product: { displayCode: string; name: string }; pickupPoint: RentalSnapshot['pickupPoint'];
  periodCode: string; durationMinutes: number; amountMinor: number; currency: string; termsVersion: string;
  reservedAt: string; reservationExpiresAt: string; paymentConfirmedAt: string | null; pickupExpiresAt: string | null;
  openedAt: string | null; inspectionDeadlineAt: string | null; startedAt: string | null; startReason: string | null; dueAt: string | null;
  reviewReason: string | null; reviewFromStatus: RentalStatus | null; closedAt: string | null;
}
export interface RentalDetail extends RentalSummary {
  serverTime: string; termsAcceptedAt: string; snapshot: RentalSnapshot;
  events: { sequence: number; type: string; fromStatus: RentalStatus | null; toStatus: RentalStatus; occurredAt: string; effectiveAt: string; reasonCode: string | null }[];
}
export interface OwnRentalsStore {
  list(token: string, query: RentalListQuery): Promise<{ items: RentalSummary[]; nextCursor: string | null; serverTime: string }>;
  detail(token: string, id: string): Promise<RentalDetail>;
}
export function rentalListQuery(value: Record<string, unknown>): RentalListQuery {
  if (Object.keys(value).some(key => !['filter', 'limit', 'cursor'].includes(key))) throw new InvalidInputError();
  const filter = value.filter ?? 'active'; const limit = value.limit ?? '20';
  if (!['active', 'history', 'all'].includes(filter as string) || typeof filter !== 'string' ||
      typeof limit !== 'string' || !/^[1-9][0-9]?$/.test(limit) || Number(limit) > 50 ||
      (value.cursor !== undefined && (typeof value.cursor !== 'string' || !value.cursor.length || value.cursor.length > 512))) throw new InvalidInputError();
  return { filter: filter as RentalFilter, limit: Number(limit), ...(value.cursor === undefined ? {} : { cursor: value.cursor as string }) };
}
