import { DatabaseService } from '../../../database/database.service.js';
import { readAuthConfig } from '../../../config/auth-environment.js';
import { AuthService } from '../../identity/index.js';
import { OwnRentalsService } from '../application/own-rentals-service.js';
import { PrismaOwnRentalsStore } from './prisma-own-rentals-store.js';
import { RentalCursor } from './rental-cursor.js';
export const ownRentalsProvider = { provide: OwnRentalsService, inject: [DatabaseService, AuthService],
  useFactory: (database: DatabaseService, auth: AuthService) => new OwnRentalsService(new PrismaOwnRentalsStore(database, auth, new RentalCursor(readAuthConfig(process.env).rateSecret))) };
