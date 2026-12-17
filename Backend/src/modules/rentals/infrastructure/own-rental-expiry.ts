import type { Prisma, Rental, RentalJob } from '../../../generated/prisma/client.js';
import { lockActiveClaims, lockExpiryItems } from '../../inventory/index.js';
import {
  expiryClock, expiryEvent, finishExpiryJobs, saveExpiries,
  type ExpiryEvent, type LockedRental,
} from './reservation-expiry.js';

type DeadlineJob = Pick<RentalJob, 'id' | 'rentalId' | 'status' | 'expectedDeadline'>;
type ExpiryTarget = Pick<Rental, 'id' | 'pickupPointId' | 'cellId' | 'inventoryItemId'>;

async function lockCurrentJobs(tx: Prisma.TransactionClient, ids: string[]) {
  const jobs = await tx.$queryRaw<DeadlineJob[]>`
    SELECT j.id, j.rental_id AS "rentalId", j.status::text AS status, j.expected_deadline AS "expectedDeadline"
    FROM rental_jobs j JOIN rentals r ON r.id = j.rental_id AND r.version = j.expected_version
    WHERE r.id = ANY(${ids}::uuid[]) AND
      ((r.status = 'reserved' AND j.kind = 'reservation_expire') OR
       (r.status = 'waiting_pickup' AND j.kind = 'pickup_expire'))
    ORDER BY j.id FOR UPDATE OF j`;
  return new Map(jobs.map(job => [job.rentalId, job]));
}

// Bound the number of bind parameters in each write, independently of the HTTP page size.
const writeBatchSize = 128;

export async function reconcileOwnExpiries(tx: Prisma.TransactionClient, userId: string) {
  // One stable database cutoff for both deadlines, even if authorization waited on a lock.
  const targets = await tx.$queryRaw<ExpiryTarget[]>`
    SELECT id, pickup_point_id AS "pickupPointId", cell_id AS "cellId", inventory_item_id AS "inventoryItemId"
    FROM rentals WHERE user_id = ${userId}::uuid AND
      ((status = 'reserved' AND reservation_expires_at <= statement_timestamp()) OR
       (status = 'waiting_pickup' AND pickup_expires_at <= statement_timestamp()))`;
  if (!targets.length) return;

  // Acquire each lock tier in stable ID order. A worker or payment can win while we wait.
  // Read the new version under lock and never follow a replacement claim to another rental.
  const placed = await lockExpiryItems(tx, targets);
  const targetIds = targets.map(row => row.id);
  const rentals = await tx.$queryRaw<LockedRental[]>`
    SELECT id, status::text AS status, version, payment_state::text AS "paymentState",
      reservation_expires_at AS "reservationExpiresAt", pickup_expires_at AS "pickupExpiresAt"
    FROM rentals WHERE user_id = ${userId}::uuid AND id = ANY(${targetIds}::uuid[])
      AND status IN ('reserved', 'waiting_pickup')
    ORDER BY id FOR UPDATE`;
  if (!rentals.length) return;
  if (rentals.some(rental => !placed.has(rental.id))) throw new Error('CLAIM_INTEGRITY');
  const ids = rentals.map(rental => rental.id);
  await lockActiveClaims(tx, ids);
  const jobs = await lockCurrentJobs(tx, ids);
  const now = await expiryClock(tx);

  for (let offset = 0; offset < rentals.length; offset += writeBatchSize) {
    const events: ExpiryEvent[] = [];
    const completed: DeadlineJob[] = [];
    for (const rental of rentals.slice(offset, offset + writeBatchSize)) {
      const event = expiryEvent(rental, now, 'system');
      if (!event) continue;
      const job = jobs.get(rental.id);
      if (!job || +job.expectedDeadline !== +event.effectiveAt) throw new Error('DEADLINE_INTEGRITY');
      events.push(event);
      completed.push(job);
    }
    await saveExpiries(tx, events);
    await finishExpiryJobs(tx, completed, 'succeeded', now);
  }
}
