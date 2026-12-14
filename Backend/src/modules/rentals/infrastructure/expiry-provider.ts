import { DatabaseService } from '../../../database/database.service.js';
import { PrismaExpiryQueue } from './prisma-expiry-queue.js';
import { ReservationWorker } from './reservation-worker.js';
export const expiryProvider = { provide: ReservationWorker, inject: [DatabaseService], useFactory: (database: DatabaseService) => new ReservationWorker(new PrismaExpiryQueue(database)) };
