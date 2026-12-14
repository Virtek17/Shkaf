import { DatabaseService } from '../../../database/database.service.js';
import { PrismaAuthStore } from './prisma-auth-store.js';
export function createAuthStoreProvider() {
  return { provide: PrismaAuthStore, inject: [DatabaseService], useFactory: (database: DatabaseService) => new PrismaAuthStore(database) };
}
