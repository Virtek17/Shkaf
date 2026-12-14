import type { Prisma, Rental } from '../../../generated/prisma/client.js';
import { finishExpiryJob, applyReservationExpiry } from './reservation-expiry.js';
export async function replacePaymentDeadline(tx: Prisma.TransactionClient, rental: Rental, now: Date) {
  await tx.$queryRaw`SELECT id FROM rental_jobs WHERE rental_id=${rental.id}::uuid ORDER BY id FOR UPDATE`;
  const jobs = await tx.rentalJob.findMany({ where: { rentalId: rental.id, status: { in: ['pending','running'] } } });
  for (const job of jobs) await finishExpiryJob(tx, job, 'obsolete', now);
  if (rental.status === 'reserved' || rental.status === 'waiting_pickup') {
    const deadline = rental.status === 'reserved' ? rental.reservationExpiresAt : rental.pickupExpiresAt!;
    await tx.rentalJob.create({ data: { rentalId: rental.id, kind: rental.status === 'reserved' ? 'reservation_expire' : 'pickup_expire', expectedVersion: rental.version, expectedDeadline: deadline, runAt: deadline, maxAttempts: 5, createdAt: now, updatedAt: now } });
  }
}
export async function paymentStarted(tx: Prisma.TransactionClient, r: Rental, attemptId: string, now: Date) {
  const next = await tx.rental.update({ where: { id: r.id }, data: { paymentState: 'unresolved', version: r.version + 1, updatedAt: now } });
  await tx.rentalEvent.create({ data: { rentalId: r.id, sequence: next.version, type: 'payment_started', fromStatus: r.status, toStatus: next.status, actorKind: 'system', requestId: attemptId, occurredAt: now, effectiveAt: now } });
  await replacePaymentDeadline(tx, next, now); return next;
}
export async function paymentApplied(tx: Prisma.TransactionClient, r: Rental, resultId: string, outcome: 'success' | 'rejected', now: Date) {
  const next = await tx.rental.update({ where: { id: r.id }, data: { version: r.version + 1, updatedAt: now,
    ...(outcome === 'success' ? { status: 'waiting_pickup', paymentState: 'confirmed', paymentConfirmedAt: now, pickupExpiresAt: new Date(+now+600000) } : { paymentState: 'rejected' }) } });
  await tx.rentalEvent.create({ data: { rentalId: r.id, sequence: next.version, type: 'payment_result_applied', fromStatus: r.status, toStatus: next.status, actorKind: 'system', requestId: resultId, occurredAt: now, effectiveAt: now } });
  await replacePaymentDeadline(tx, next, now); return next;
}
export async function paymentConflict(tx: Prisma.TransactionClient, r: Rental, now: Date) {
  if (r.closedAt || r.status === 'review') return r;
  const next = await tx.rental.update({ where: { id: r.id }, data: { status: 'review', reviewFromStatus: r.status, reviewReason: 'PAYMENT_CONFLICT', version: r.version+1, updatedAt: now } });
  await tx.rentalEvent.create({ data: { rentalId: r.id, sequence: next.version, type: 'review_requested', fromStatus: r.status, toStatus: 'review', actorKind: 'system', reasonCode: 'PAYMENT_CONFLICT', occurredAt: now, effectiveAt: now } });
  await replacePaymentDeadline(tx,next,now); return next;
}
export async function settlePaymentDeadline(tx: Prisma.TransactionClient, r: Rental, now: Date) {
  if (await applyReservationExpiry(tx,r,now,'system')) { const next=await tx.rental.findUniqueOrThrow({where:{id:r.id}}); await replacePaymentDeadline(tx,next,now); return next; }
  return r;
}
