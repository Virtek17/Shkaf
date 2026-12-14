import type { Prisma } from '../../../generated/prisma/client.js';
import { readQuoteLocation } from '../../locations/index.js';
export async function readQuoteItem(tx: Prisma.TransactionClient, itemId: string, reserve = false) {
  const initial = await tx.inventoryItem.findUnique({ where: { id: itemId } });
  if (!initial) return null;
  const location = initial.assignedCellId ? await readQuoteLocation(tx, initial.assignedCellId, reserve) : null;
  if (reserve) await tx.$queryRaw`SELECT id FROM inventory_items WHERE id=${itemId}::uuid FOR NO KEY UPDATE`;
  else await tx.$queryRaw`SELECT id FROM inventory_items WHERE id=${itemId}::uuid FOR SHARE`;
  const item = await tx.inventoryItem.findUnique({ where: { id: itemId } });
  if (!item) return null;
  const claim = await tx.inventoryClaim.findFirst({ where: { inventoryItemId: item.id, releasedAt: null }, select: { id: true } });
  const place = location && location.id === item.assignedCellId ? location : null;
  return { item, location: place, available: item.status === 'in_service' && !!place && place.status === 'available' && place.locker.status === 'available' && place.locker.pickupPoint.status === 'available' && !claim };
}
