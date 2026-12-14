import type { Prisma, RentalJob } from '../../../generated/prisma/client.js';
import { DatabaseService } from '../../../database/database.service.js';
import { readQuoteItem, lockInventoryClaim, releaseInventoryClaim } from '../../inventory/index.js';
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
export async function finishExpiryJob(tx: Prisma.TransactionClient, job: RentalJob, status: 'succeeded' | 'obsolete', now: Date) {
  if (['succeeded', 'obsolete', 'failed'].includes(job.status)) return;
  await tx.rentalJob.update({ where: { id: job.id }, data: { status, finishedAt: now, leaseOwner: null, lockedUntil: null, lastErrorCode: null, updatedAt: now } });
}
export async function applyReservationExpiry(tx: Prisma.TransactionClient, rental: Awaited<ReturnType<typeof lockExpiryRental>>, now: Date, actorKind: 'system' | 'worker') {
  const decision = expiryDecision(rental, now);
  if (!decision) return null;
  const deadline = rental.status === 'waiting_pickup' ? rental.pickupExpiresAt! : rental.reservationExpiresAt;
  const reason = decision === 'expired' ? 'RESERVATION_EXPIRED' : rental.status === 'waiting_pickup' ? 'PICKUP_EXPIRED' : 'PAYMENT_UNRESOLVED';
  await tx.rental.update({ where: { id: rental.id }, data: { status: decision, version: rental.version + 1, updatedAt: now,
    ...(decision === 'expired' ? { closedAt: deadline } : { reviewFromStatus: rental.status, reviewReason: reason }) } });
  if (decision === 'expired') await releaseInventoryClaim(tx, rental.id, deadline);
  await tx.rentalEvent.create({ data: { rentalId: rental.id, sequence: rental.version + 1,
    type: decision === 'expired' ? 'reservation_expired' : 'review_requested', fromStatus: rental.status, toStatus: decision,
    actorKind, occurredAt: now, effectiveAt: deadline, reasonCode: reason } });
  return decision;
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

