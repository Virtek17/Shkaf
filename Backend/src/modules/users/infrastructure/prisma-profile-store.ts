import { DatabaseService } from '../../../database/database.service.js';
import { AuthService, PrismaAuthTransaction } from '../../identity/index.js';
import type { ProfilePatch, ProfileStore } from '../domain/profile.js';
export class PrismaProfileStore implements ProfileStore {
  constructor(private readonly database: DatabaseService, private readonly auth: AuthService) {}
  own(accessToken: string, patch?: ProfilePatch) {
    return this.database.getClient().$transaction(async tx => {
      const principal = await this.auth.authorize(new PrismaAuthTransaction(tx), accessToken);
      const select = { id: true, displayName: true, email: true, rentalReminders: true } as const;
      const user = patch
        ? await tx.user.update({ where: { id: principal.userId }, data: patch, select })
        : await tx.user.findUniqueOrThrow({ where: { id: principal.userId }, select });
      return { id: user.id, displayName: user.displayName, email: user.email, preferences: { rentalReminders: user.rentalReminders } };
    }, { timeout: 10_000 });
  }
}
