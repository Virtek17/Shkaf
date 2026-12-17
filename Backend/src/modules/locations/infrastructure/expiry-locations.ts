import type { Prisma } from '../../../generated/prisma/client.js';

// Keep the same point -> locker -> cell order as readQuoteLocation.
export async function lockExpiryLocations(tx: Prisma.TransactionClient, pointIds: string[], cellIds: string[]) {
  await tx.$queryRaw`SELECT id FROM pickup_points WHERE id = ANY(${pointIds}::uuid[])
    ORDER BY id FOR NO KEY UPDATE`;
  const lockers = await tx.$queryRaw<{ id: string; pointId: string }[]>`
    SELECT id, pickup_point_id AS "pointId" FROM locker_devices
    WHERE pickup_point_id = ANY(${pointIds}::uuid[])
      AND id IN (SELECT locker_id FROM locker_cells WHERE id = ANY(${cellIds}::uuid[]))
    ORDER BY id FOR NO KEY UPDATE`;
  const cells = await tx.$queryRaw<{ id: string; lockerId: string }[]>`
    SELECT id, locker_id AS "lockerId" FROM locker_cells
    WHERE id = ANY(${cellIds}::uuid[]) ORDER BY id FOR NO KEY UPDATE`;
  const points = new Map(lockers.map(locker => [locker.id, locker.pointId]));
  return new Map(cells.map(cell => [cell.id, points.get(cell.lockerId)]));
}
