import type { Prisma } from '../../../generated/prisma/client.js';

// Profile, reminder preference and role share the caller's registration transaction.
export async function registerRenter(tx: Prisma.TransactionClient, displayName: string): Promise<string> {
  const user = await tx.user.create({ data: { displayName } });
  await tx.userRoleGrant.create({ data: { userId: user.id, role: 'renter', source: 'registration' } });
  return user.id;
}
