import { OwnRentalsController } from './controllers/own-rentals.controller.js';
import { ownRentalsProvider } from './infrastructure/own-rentals-provider.js';
import { expiryProvider } from './infrastructure/expiry-provider.js';
import { BookingController } from './controllers/booking.controller.js';
import { bookingProvider } from './infrastructure/booking-provider.js';
import { Module } from '@nestjs/common';
import { DatabaseModule } from '../../database/database.module.js';
import { IdentityModule } from '../identity/index.js';
import { QuoteController } from './controllers/quote.controller.js';
import { quoteProvider } from './infrastructure/quote-provider.js';
@Module({ imports: [DatabaseModule, IdentityModule], controllers: [QuoteController, BookingController, OwnRentalsController], providers: [quoteProvider, bookingProvider, expiryProvider, ownRentalsProvider] })
export class RentalsModule {}
