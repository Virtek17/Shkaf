import { DatabaseService } from '../../../database/database.service.js';
import { AuthService } from '../../identity/index.js';
import { ProfileService } from '../application/profile-service.js';
import { PrismaProfileStore } from './prisma-profile-store.js';
export const profileProvider = {
  provide: ProfileService, inject: [DatabaseService, AuthService],
  useFactory: (database: DatabaseService, auth: AuthService) => new ProfileService(new PrismaProfileStore(database, auth)),
};
