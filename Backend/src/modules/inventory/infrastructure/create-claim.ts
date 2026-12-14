import type { Prisma } from '../../../generated/prisma/client.js';
export function createInventoryClaim(tx: Prisma.TransactionClient, target: { rentalId: string; inventoryItemId: string; cellId: string; createdAt: Date }) {
  return tx.inventoryClaim.create({ data: target });
}
