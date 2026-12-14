import { DatabaseService } from '../../../database/database.service.js';
import { Prisma, type Rental } from '../../../generated/prisma/client.js';
import { OperationError } from '../../../common/errors/operation-error.js';
import { AuthService, PrismaAuthTransaction } from '../../identity/index.js';
import type { OwnRentalsStore, RentalListQuery, RentalSnapshot, RentalSummary } from '../domain/own-rentals.js';
import { expiryClock, reconcileExpiredItemInTransaction } from './reservation-expiry.js';
import { RentalCursor } from './rental-cursor.js';
const iso = (value: Date | null) => value?.toISOString() ?? null;
function snapshotOf(rental: Rental): RentalSnapshot {
  const s = rental.snapshot as unknown as RentalSnapshot;
  return { version: 1,
    inventoryItem: { id: s.inventoryItem.id, productId: s.inventoryItem.productId, displayCode: s.inventoryItem.displayCode, name: s.inventoryItem.name, description: s.inventoryItem.description, conditionLabel: s.inventoryItem.conditionLabel, conditionDetails: s.inventoryItem.conditionDetails },
    kit: s.kit.map(k => ({ name: k.name, quantity: k.quantity, position: k.position })),
    pickupPoint: { id: s.pickupPoint.id, name: s.pickupPoint.name, address: s.pickupPoint.address }, cell: { id: s.cell.id, number: s.cell.number },
    tariff: { id: s.tariff.id, revision: s.tariff.revision, periodCode: s.tariff.periodCode, durationMinutes: s.tariff.durationMinutes, amountMinor: s.tariff.amountMinor, currency: s.tariff.currency },
    terms: { version: s.terms.version, hash: s.terms.hash, text: s.terms.text } };
}
function summary(r: Rental): RentalSummary {
  const s = snapshotOf(r);
  return { rentalId: r.id, status: r.status, version: r.version, paymentState: r.paymentState,
    inventoryItemId: r.inventoryItemId, product: { displayCode: s.inventoryItem.displayCode, name: s.inventoryItem.name }, pickupPoint: s.pickupPoint,
    periodCode: r.periodCode === 'three_hours' ? 'three-hours' : r.periodCode, durationMinutes: r.durationMinutes, amountMinor: r.amountMinor, currency: r.currency, termsVersion: r.termsVersion,
    reservedAt: r.reservedAt.toISOString(), reservationExpiresAt: r.reservationExpiresAt.toISOString(), paymentConfirmedAt: iso(r.paymentConfirmedAt), pickupExpiresAt: iso(r.pickupExpiresAt),
    openedAt: iso(r.openedAt), inspectionDeadlineAt: iso(r.inspectionDeadlineAt), startedAt: iso(r.startedAt), startReason: r.startReason, dueAt: iso(r.dueAt), reviewReason: r.reviewReason, reviewFromStatus: r.reviewFromStatus, closedAt: iso(r.closedAt) };
}
export class PrismaOwnRentalsStore implements OwnRentalsStore {
  constructor(private readonly database: DatabaseService, private readonly auth: AuthService, private readonly cursor: RentalCursor) {}
  private async reconcile(tx: Prisma.TransactionClient, userId: string) {
    const time = await expiryClock(tx);
    // Only live reservations are inspected, not the user's complete history. Stable point/cell order across readers.
    const due = await tx.rental.findMany({ where: { userId, OR: [{ status: 'reserved', reservationExpiresAt: { lte: time } }, { status: 'waiting_pickup', pickupExpiresAt: { lte: time } }] },
      orderBy: [{ pickupPointId: 'asc' }, { cellId: 'asc' }, { inventoryItemId: 'asc' }], select: { inventoryItemId: true } });
    for (const row of due) await reconcileExpiredItemInTransaction(tx, row.inventoryItemId);
  }
  list(token: string, query: RentalListQuery) {
    return this.database.getClient().$transaction(async tx => {
      const principal = await this.auth.authorize(new PrismaAuthTransaction(tx), token);
      const position = query.cursor ? this.cursor.decode(query.cursor, principal.userId, query.filter) : null;
      await this.reconcile(tx, principal.userId);
      const group = query.filter === 'active' ? Prisma.sql`AND closed_at IS NULL` : query.filter === 'history' ? Prisma.sql`AND closed_at IS NOT NULL` : Prisma.empty;
      const rows = await tx.$queryRaw<{ id: string }[]>(Prisma.sql`SELECT id FROM rentals WHERE user_id=${principal.userId}::uuid ${group}
        ${position ? Prisma.sql`AND (reserved_at,id)<(${position.reservedAt}::timestamptz,${position.id}::uuid)` : Prisma.empty}
        ORDER BY reserved_at DESC,id DESC LIMIT ${query.limit + 1} FOR SHARE`);
      const visible = rows.slice(0, query.limit);
      const rentals = await tx.rental.findMany({ where: { userId: principal.userId, id: { in: visible.map(row => row.id) } }, orderBy: [{ reservedAt: 'desc' }, { id: 'desc' }] });
      const last = rentals.at(-1);
      return { items: rentals.map(summary), nextCursor: rows.length > query.limit && last ? this.cursor.encode(last, principal.userId, query.filter) : null, serverTime: (await expiryClock(tx)).toISOString() };
    }, { timeout: 15000 });
  }
  detail(token: string, id: string) {
    return this.database.getClient().$transaction(async tx => {
      const principal = await this.auth.authorize(new PrismaAuthTransaction(tx), token);
      const owned = await tx.rental.findFirst({ where: { id, userId: principal.userId }, select: { inventoryItemId: true, status: true } });
      if (!owned) throw new OperationError('RENTAL_NOT_FOUND');
      if (['reserved','waiting_pickup'].includes(owned.status)) await reconcileExpiredItemInTransaction(tx, owned.inventoryItemId);
      await tx.$queryRaw`SELECT id FROM rentals WHERE id=${id}::uuid AND user_id=${principal.userId}::uuid FOR SHARE`;
      const rental = await tx.rental.findFirstOrThrow({ where: { id, userId: principal.userId }, include: { events: { orderBy: { sequence: 'asc' }, select: { sequence: true, type: true, fromStatus: true, toStatus: true, occurredAt: true, effectiveAt: true, reasonCode: true } } } });
      return { ...summary(rental), serverTime: (await expiryClock(tx)).toISOString(), termsAcceptedAt: rental.termsAcceptedAt.toISOString(), snapshot: snapshotOf(rental),
        events: rental.events.map(event => ({ ...event, occurredAt: event.occurredAt.toISOString(), effectiveAt: event.effectiveAt.toISOString() })) };
    }, { timeout: 15000 });
  }
}
