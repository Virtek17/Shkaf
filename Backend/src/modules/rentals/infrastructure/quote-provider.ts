import { DatabaseService } from '../../../database/database.service.js';
import { AuthService } from '../../identity/index.js';
import { readRentalTerms } from '../../policies/index.js';
import { QuoteService } from '../application/quote-service.js';
import { PrismaQuoteStore } from './prisma-quote-store.js';
export const quoteProvider = {
  provide: QuoteService, inject: [DatabaseService, AuthService],
  useFactory: (database: DatabaseService, auth: AuthService) => new QuoteService(new PrismaQuoteStore(database, auth, readRentalTerms(process.env))),
};
