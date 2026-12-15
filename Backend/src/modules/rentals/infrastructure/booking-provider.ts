import { DatabaseService } from '../../../database/database.service.js';
import { AuthService } from '../../identity/index.js';
import { readRentalTerms } from '../../policies/index.js';
import { BookingService } from '../application/booking-service.js';
import { bookingPresenter } from '../controllers/booking-presenter.js';
import { PrismaBookingStore } from './prisma-booking-store.js';
export const bookingProvider = {
  provide: BookingService, inject: [DatabaseService, AuthService],
  useFactory: (database: DatabaseService, auth: AuthService) => new BookingService(
    new PrismaBookingStore(database, auth, readRentalTerms(process.env)),
    bookingPresenter,
  ),
};
