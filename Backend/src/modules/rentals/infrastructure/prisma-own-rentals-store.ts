import { DatabaseService } from '../../../database/database.service.js';
import { Prisma, type Rental } from '../../../generated/prisma/client.js';
import { OperationError } from '../../../common/errors/operation-error.js';
import { AuthService, PrismaAuthTransaction } from '../../identity/index.js';
import type { OwnRentalsStore, RentalListQuery, RentalSnapshot, RentalSummary } from '../domain/own-rentals.js';
import { expiryClock, reconcileExpiredItemInTransaction } from './reservation-expiry.js';
import { reconcileOwnExpiries } from './own-rental-expiry.js';
import { RentalCursor } from './rental-cursor.js';
import { readRentalSnapshot } from './rental-snapshot.js';

// Compare JSONB inside the existing lock query, without transferring a second snapshot.
async function lockOwnRentals(tx: Prisma.TransactionClient, userId: string, selection: Prisma.Sql, limit: number) {
  const rows = await tx.$queryRaw<{ id: string; matchesQuote: boolean }[]>(Prisma.sql`
    SELECT r.id, EXISTS (
      SELECT 1 FROM rental_quotes q WHERE q.id = r.quote_id AND q.snapshot = r.snapshot
    ) AS "matchesQuote"
    FROM rentals r WHERE r.user_id = ${userId}::uuid ${selection} FOR SHARE OF r`);
  const visible = rows.slice(0, limit);
  if (visible.some(row => row.matchesQuote !== true)) throw new Error('RENTAL_SNAPSHOT_INTEGRITY');
  return { ids: visible.map(row => row.id), hasMore: rows.length > limit };
}

const iso = (value: Date | null) => value?.toISOString() ?? null;
function summary(r: Rental, s: RentalSnapshot): RentalSummary {
  return { rentalId: r.id, status: r.status, version: r.version, paymentState: r.paymentState,
    inventoryItemId: r.inventoryItemId, product: { displayCode: s.inventoryItem.displayCode, name: s.inventoryItem.name }, pickupPoint: s.pickupPoint,
    periodCode: s.tariff.periodCode, durationMinutes: r.durationMinutes, amountMinor: r.amountMinor, currency: r.currency, termsVersion: r.termsVersion,
    reservedAt: r.reservedAt.toISOString(), reservationExpiresAt: r.reservationExpiresAt.toISOString(), paymentConfirmedAt: iso(r.paymentConfirmedAt), pickupExpiresAt: iso(r.pickupExpiresAt),
    openedAt: iso(r.openedAt), inspectionDeadlineAt: iso(r.inspectionDeadlineAt), startedAt: iso(r.startedAt), startReason: r.startReason, dueAt: iso(r.dueAt), reviewReason: r.reviewReason, reviewFromStatus: r.reviewFromStatus, closedAt: iso(r.closedAt) };
}
export class PrismaOwnRentalsStore implements OwnRentalsStore {
  constructor(private readonly database: DatabaseService, private readonly auth: AuthService, private readonly cursor: RentalCursor) {}
  private readonly reconcile = reconcileOwnExpiries;
  list(token: string, query: RentalListQuery) {
    return this.database.getClient().$transaction(async tx => {
      const principal = await this.auth.authorize(new PrismaAuthTransaction(tx), token);
      const position = query.cursor ? this.cursor.decode(query.cursor, principal.userId, query.filter) : null;
      await this.reconcile(tx, principal.userId);
      const group = query.filter === 'active' ? Prisma.sql`AND closed_at IS NULL` : query.filter === 'history' ? Prisma.sql`AND closed_at IS NOT NULL` : Prisma.empty;
      const { ids, hasMore } = await lockOwnRentals(tx, principal.userId, Prisma.sql`${group}
        ${position ? Prisma.sql`AND (reserved_at,id)<(${position.reservedAt}::timestamptz,${position.id}::uuid)` : Prisma.empty}
        ORDER BY reserved_at DESC,id DESC LIMIT ${query.limit + 1}`, query.limit);
      const rentals = await tx.rental.findMany({ where: { userId: principal.userId, id: { in: ids } }, orderBy: [{ reservedAt: 'desc' }, { id: 'desc' }] });
      const last = rentals.at(-1);
      const items = rentals.map(rental => summary(rental, readRentalSnapshot(rental)));
      return { items, nextCursor: hasMore && last ? this.cursor.encode(last, principal.userId, query.filter) : null, serverTime: (await expiryClock(tx)).toISOString() };
    }, { timeout: 15000 });
  }
  detail(token: string, id: string) {
    return this.database.getClient().$transaction(async tx => {
      const principal = await this.auth.authorize(new PrismaAuthTransaction(tx), token);
      const owned = await tx.rental.findFirst({ where: { id, userId: principal.userId }, select: { inventoryItemId: true, status: true } });
      if (!owned) throw new OperationError('RENTAL_NOT_FOUND');
      if (['reserved','waiting_pickup'].includes(owned.status)) await reconcileExpiredItemInTransaction(tx, owned.inventoryItemId);
      await lockOwnRentals(tx, principal.userId, Prisma.sql`AND r.id = ${id}::uuid`, 1);
      const rental = await tx.rental.findFirstOrThrow({ where: { id, userId: principal.userId }, include: { events: { orderBy: { sequence: 'asc' }, select: { sequence: true, type: true, fromStatus: true, toStatus: true, occurredAt: true, effectiveAt: true, reasonCode: true } } } });
      const snapshot = readRentalSnapshot(rental);
      return { ...summary(rental, snapshot), serverTime: (await expiryClock(tx)).toISOString(), termsAcceptedAt: rental.termsAcceptedAt.toISOString(), snapshot,
        events: rental.events.map(event => ({ ...event, occurredAt: event.occurredAt.toISOString(), effectiveAt: event.effectiveAt.toISOString() })) };
    }, { timeout: 15000 });
  }
}
