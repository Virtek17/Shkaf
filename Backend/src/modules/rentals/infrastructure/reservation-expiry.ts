import { Prisma, type Rental, type RentalJob } from '../../../generated/prisma/client.js';
import { DatabaseService } from '../../../database/database.service.js';
import { readQuoteItem, lockInventoryClaim, releaseExpiredClaims } from '../../inventory/index.js';
import { expiryDecision } from '../domain/reservation-expiry.js';
export async function expiryClock(tx: Prisma.TransactionClient): Promise<Date> {
  const [row] = await tx.$queryRaw<{ now: Date }[]>`SELECT date_trunc('milliseconds',clock_timestamp()) AS now`;
  return row.now;
}
export async function lockExpiryRental(tx: Prisma.TransactionClient, rentalId: string) {
  const initial = await tx.rental.findUnique({ where: { id: rentalId } });
  if (!initial) throw new Error('RENTAL_INTEGRITY');
  const item = await readQuoteItem(tx, initial.inventoryItemId, true);
  await tx.$queryRaw`SELECT id FROM rentals WHERE id=${rentalId}::uuid FOR UPDATE`;
  const rental = await tx.rental.findUniqueOrThrow({ where: { id: rentalId } });
  const claim = await lockInventoryClaim(tx, rentalId);
  if (!rental.closedAt && (!item || item.item.assignedCellId !== rental.cellId || item.location?.locker.pickupPointId !== rental.pickupPointId || !claim || claim.releasedAt)) throw new Error('CLAIM_INTEGRITY');
  return rental;
}
type LockedJob = Pick<RentalJob, 'id' | 'status'>;
export async function finishExpiryJobs(tx: Prisma.TransactionClient, jobs: LockedJob[], status: 'succeeded' | 'obsolete', now: Date) {
  const ids = jobs.filter(j => j.status === 'pending' || j.status === 'running').map(j => j.id);
  if (!ids.length) return;
  const result = await tx.rentalJob.updateMany({
    where: { id: { in: ids }, status: { in: ['pending', 'running'] } },
    data: { status, finishedAt: now, leaseOwner: null, lockedUntil: null, lastErrorCode: null, updatedAt: now },
  });
  if (result.count !== ids.length) throw new Error('DEADLINE_INTEGRITY');
}
export function finishExpiryJob(tx: Prisma.TransactionClient, job: LockedJob, status: 'succeeded' | 'obsolete', now: Date) {
  return finishExpiryJobs(tx, [job], status, now);
}

export type LockedRental = Pick<Rental, 'id' | 'status' | 'version' | 'paymentState' | 'reservationExpiresAt' | 'pickupExpiresAt'>;
export function expiryEvent(rental: LockedRental, now: Date, actorKind: 'system' | 'worker') {
  const decision = expiryDecision(rental, now);
  if (!decision) return null;
  const deadline = rental.status === 'waiting_pickup' ? rental.pickupExpiresAt : rental.reservationExpiresAt;
  if (!deadline) throw new Error('DEADLINE_INTEGRITY');
  const reason = decision === 'expired' ? 'RESERVATION_EXPIRED' : rental.status === 'waiting_pickup' ? 'PICKUP_EXPIRED' : 'PAYMENT_UNRESOLVED';
  return { rentalId: rental.id, sequence: rental.version + 1,
    type: decision === 'expired' ? 'reservation_expired' : 'review_requested', fromStatus: rental.status, toStatus: decision,
    actorKind, occurredAt: now, effectiveAt: deadline, reasonCode: reason };
}

export type ExpiryEvent = NonNullable<ReturnType<typeof expiryEvent>>;

// The list, worker, payments and single-item fallback all persist the same transition.
export async function saveExpiries(tx: Prisma.TransactionClient, events: ExpiryEvent[]) {
  if (!events.length) return;
  const rows = Prisma.join(events.map(event => Prisma.sql`(
    ${event.rentalId}::uuid, ${event.sequence - 1}::int, ${event.toStatus}::"RentalStatus",
    ${event.reasonCode}::text, ${event.effectiveAt}::timestamptz, ${event.occurredAt}::timestamptz
  )`));
  const count = await tx.$executeRaw`
    UPDATE rentals r SET status = d.status, version = r.version + 1, updated_at = d.processed,
      closed_at = CASE WHEN d.status = 'expired' THEN d.deadline END,
      review_from_status = CASE WHEN d.status = 'review' THEN r.status END,
      review_reason = CASE WHEN d.status = 'review' THEN d.reason END
    FROM (VALUES ${rows}) AS d(id, version, status, reason, deadline, processed)
    WHERE r.id = d.id AND r.version = d.version AND r.closed_at IS NULL`;
  if (count !== events.length) throw new Error('RENTAL_INTEGRITY');
  await releaseExpiredClaims(tx, events.filter(event => event.toStatus === 'expired'));
  await tx.rentalEvent.createMany({ data: events });
}

export async function applyReservationExpiry(tx: Prisma.TransactionClient, rental: LockedRental, now: Date, actorKind: 'system' | 'worker') {
  const event = expiryEvent(rental, now, actorKind);
  if (!event) return null;
  await saveExpiries(tx, [event]);
  return event.toStatus;
}
export async function reconcileExpiredItemInTransaction(tx: Prisma.TransactionClient, itemId: string) {
    const active = await tx.inventoryClaim.findFirst({ where: { inventoryItemId: itemId, releasedAt: null }, select: { rentalId: true } });
    if (!active) return;
    const rental = await lockExpiryRental(tx, active.rentalId);
    const kind = rental.status === 'waiting_pickup' ? 'pickup_expire' : 'reservation_expire';
    const jobs = await tx.$queryRaw<{ id: string }[]>`SELECT id FROM rental_jobs WHERE rental_id=${rental.id}::uuid AND kind=${kind}::"RentalJobKind" AND expected_version=${rental.version} ORDER BY id FOR UPDATE`;
    if (!jobs.length) return;
    const job = await tx.rentalJob.findFirstOrThrow({ where: { rentalId: rental.id, kind, expectedVersion: rental.version } });
    const now = await expiryClock(tx);
    if (job.expectedDeadline.getTime() !== (rental.status === 'waiting_pickup' ? rental.pickupExpiresAt! : rental.reservationExpiresAt).getTime()) throw new Error('DEADLINE_INTEGRITY');
    if (await applyReservationExpiry(tx, rental, now, 'system')) await finishExpiryJob(tx, job, 'succeeded', now);
}
// Quote/booking callers use an independent transaction; own reads reconcile within their authorized transaction.
export async function reconcileExpiredItem(database: DatabaseService, itemId: string) {
  return database.getClient().$transaction(tx => reconcileExpiredItemInTransaction(tx, itemId), { timeout: 15000 });
}

