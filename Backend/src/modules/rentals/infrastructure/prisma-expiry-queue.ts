import { DatabaseService } from '../../../database/database.service.js';
import type { ExpiryLease, ExpiryQueue, ExpiryResult } from '../domain/reservation-expiry.js';
import { applyReservationExpiry, expiryClock, finishExpiryJob, lockExpiryRental } from './reservation-expiry.js';
export const expiryLeaseMs = 30000;
export class PrismaExpiryQueue implements ExpiryQueue {
  constructor(private readonly database: DatabaseService) {}
  claim(owner: string): Promise<ExpiryLease | null> {
    return this.database.getClient().$transaction(async tx => {
      const rows = await tx.$queryRaw<{ id: string }[]>`SELECT id FROM rental_jobs
        WHERE kind IN ('reservation_expire','pickup_expire') AND run_at <= clock_timestamp() AND
          (status='pending' OR (status='running' AND locked_until <= clock_timestamp()))
        ORDER BY run_at,id LIMIT 1 FOR UPDATE SKIP LOCKED`;
      if (!rows.length) return null;
      const job = await tx.rentalJob.findUniqueOrThrow({ where: { id: rows[0].id } });
      const now = await expiryClock(tx);
      if (job.attempts >= job.maxAttempts) {
        await tx.rentalJob.update({ where: { id: job.id }, data: { status: 'failed', leaseOwner: null, lockedUntil: null, finishedAt: now, updatedAt: now, lastErrorCode: 'ATTEMPTS_EXHAUSTED' } });
        return null;
      }
      const next = await tx.rentalJob.update({ where: { id: job.id }, data: { status: 'running', leaseOwner: owner, leaseToken: job.leaseToken + 1,
        attempts: job.attempts + 1, lockedUntil: new Date(+now + expiryLeaseMs), updatedAt: now } });
      return { id: next.id, rentalId: next.rentalId, owner, token: next.leaseToken };
    }, { timeout: 5000 });
  }
  process(lease: ExpiryLease): Promise<ExpiryResult> {
    return this.database.getClient().$transaction(async tx => {
      const rental = await lockExpiryRental(tx, lease.rentalId);
      await tx.$queryRaw`SELECT id FROM rental_jobs WHERE id=${lease.id}::uuid FOR UPDATE`;
      const job = await tx.rentalJob.findUniqueOrThrow({ where: { id: lease.id } });
      const now = await expiryClock(tx);
      if (job.rentalId !== rental.id || job.status !== 'running' || job.leaseOwner !== lease.owner || job.leaseToken !== lease.token || !job.lockedUntil || now >= job.lockedUntil) return 'lost';
      const expected = rental.status === 'waiting_pickup' ? rental.pickupExpiresAt : rental.reservationExpiresAt;
      const kind = rental.status === 'waiting_pickup' ? 'pickup_expire' : 'reservation_expire';
      if (job.kind !== kind || job.expectedVersion !== rental.version || !expected || job.expectedDeadline.getTime() !== expected.getTime() || !['reserved','waiting_pickup'].includes(rental.status)) {
        await finishExpiryJob(tx, job, 'obsolete', now); return 'obsolete';
      }
      const decision = await applyReservationExpiry(tx, rental, now, 'worker');
      if (!decision) throw new Error('DEADLINE_NOT_REACHED');
      await finishExpiryJob(tx, job, 'succeeded', now);
      return decision;
    }, { timeout: 15000 });
  }
  async fail(lease: ExpiryLease) {
    await this.database.getClient().$transaction(async tx => {
      await tx.$queryRaw`SELECT id FROM rental_jobs WHERE id=${lease.id}::uuid FOR UPDATE`;
      const job = await tx.rentalJob.findUniqueOrThrow({ where: { id: lease.id } });
      const now = await expiryClock(tx);
      if (job.status !== 'running' || job.leaseOwner !== lease.owner || job.leaseToken !== lease.token || !job.lockedUntil || now >= job.lockedUntil) return;
      const exhausted = job.attempts >= job.maxAttempts;
      await tx.rentalJob.update({ where: { id: job.id }, data: { status: exhausted ? 'failed' : 'pending', leaseOwner: null, lockedUntil: null,
        ...(exhausted ? { finishedAt: now } : { runAt: new Date(Math.max(+job.expectedDeadline, +now + Math.min(30000, 1000 * 2 ** (job.attempts - 1)))) }),
        lastErrorCode: 'EXPIRY_TRANSACTION_FAILED', updatedAt: now } });
    }, { timeout: 5000 });
  }
}
