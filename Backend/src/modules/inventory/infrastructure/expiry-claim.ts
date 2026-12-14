import type { Prisma } from '../../../generated/prisma/client.js';
export async function lockInventoryClaim(tx: Prisma.TransactionClient, rentalId: string) {
  await tx.$queryRaw`SELECT id FROM inventory_claims WHERE rental_id=${rentalId}::uuid FOR UPDATE`;
  return tx.inventoryClaim.findUnique({ where: { rentalId } });
}
export async function releaseInventoryClaim(tx: Prisma.TransactionClient, rentalId: string, at: Date) {
  const result = await tx.inventoryClaim.updateMany({ where: { rentalId, releasedAt: null }, data: { releasedAt: at, releaseReason: 'RESERVATION_EXPIRED' } });
  if (result.count !== 1) throw new Error('CLAIM_INTEGRITY');
}
