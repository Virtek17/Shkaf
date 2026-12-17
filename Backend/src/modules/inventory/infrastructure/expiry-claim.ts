import { Prisma } from '../../../generated/prisma/client.js';
import { lockExpiryLocations } from '../../locations/index.js';

interface ExpiryTarget {
  id: string;
  inventoryItemId: string;
  cellId: string;
  pickupPointId: string;
}

export async function lockExpiryItems(tx: Prisma.TransactionClient, targets: ExpiryTarget[]) {
  const points = await lockExpiryLocations(tx, [...new Set(targets.map(t => t.pickupPointId))], targets.map(t => t.cellId));
  const ids = targets.map(t => t.inventoryItemId);
  const items = await tx.$queryRaw<{ id: string; cellId: string | null }[]>`
    SELECT id, assigned_cell_id AS "cellId" FROM inventory_items
    WHERE id = ANY(${ids}::uuid[]) ORDER BY id FOR NO KEY UPDATE`;
  const placements = new Map(items.map(item => [item.id, item.cellId]));
  // A worker may have closed a rental while we waited. Check placement only for still-live rentals.
  return new Set(targets.filter(t => placements.get(t.inventoryItemId) === t.cellId &&
    points.get(t.cellId) === t.pickupPointId).map(t => t.id));
}

export async function lockActiveClaims(tx: Prisma.TransactionClient, rentalIds: string[]) {
  const claims = await tx.$queryRaw<{ rentalId: string }[]>`
    SELECT rental_id AS "rentalId" FROM inventory_claims
    WHERE rental_id = ANY(${rentalIds}::uuid[]) AND released_at IS NULL
    ORDER BY rental_id FOR UPDATE`;
  if (claims.length !== rentalIds.length) throw new Error('CLAIM_INTEGRITY');
}

export async function lockInventoryClaim(tx: Prisma.TransactionClient, rentalId: string) {
  await tx.$queryRaw`SELECT id FROM inventory_claims WHERE rental_id=${rentalId}::uuid FOR UPDATE`;
  return tx.inventoryClaim.findUnique({ where: { rentalId } });
}
export async function releaseExpiredClaims(tx: Prisma.TransactionClient, releases: { rentalId: string; effectiveAt: Date }[]) {
  if (!releases.length) return;
  const rows = Prisma.join(releases.map(row => Prisma.sql`(${row.rentalId}::uuid, ${row.effectiveAt}::timestamptz)`));
  const count = await tx.$executeRaw`
    UPDATE inventory_claims c SET released_at = d.deadline, release_reason = 'RESERVATION_EXPIRED'
    FROM (VALUES ${rows}) AS d(id, deadline)
    WHERE c.rental_id = d.id AND c.released_at IS NULL`;
  if (count !== releases.length) throw new Error('CLAIM_INTEGRITY');
}
