import type { Prisma } from '../../../generated/prisma/client.js';
export async function readQuoteLocation(tx: Prisma.TransactionClient, cellId: string, reserve = false) {
  const initial = await tx.lockerCell.findUnique({ where: { id: cellId }, include: { locker: true } });
  if (!initial) return null;
  if (reserve) await tx.$queryRaw`SELECT id FROM pickup_points WHERE id=${initial.locker.pickupPointId}::uuid FOR NO KEY UPDATE`;
  else await tx.$queryRaw`SELECT id FROM pickup_points WHERE id=${initial.locker.pickupPointId}::uuid FOR SHARE`;
  if (reserve) await tx.$queryRaw`SELECT id FROM locker_devices WHERE id=${initial.lockerId}::uuid FOR NO KEY UPDATE`;
  else await tx.$queryRaw`SELECT id FROM locker_devices WHERE id=${initial.lockerId}::uuid FOR SHARE`;
  if (reserve) await tx.$queryRaw`SELECT id FROM locker_cells WHERE id=${cellId}::uuid FOR NO KEY UPDATE`;
  else await tx.$queryRaw`SELECT id FROM locker_cells WHERE id=${cellId}::uuid FOR SHARE`;
  const cell = await tx.lockerCell.findUnique({ where: { id: cellId }, include: { locker: { include: { pickupPoint: true } } } });
  if (!cell || cell.lockerId !== initial.lockerId || cell.locker.pickupPointId !== initial.locker.pickupPointId) return null;
  return cell;
}
