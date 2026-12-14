import { reconcileExpiredItem } from './reservation-expiry.js';
import { readQuoteSource } from './quote-source.js';
import { DatabaseService } from '../../../database/database.service.js';
import type { Prisma, RentalQuote, TariffPeriod } from '../../../generated/prisma/client.js';
import { OperationError } from '../../../common/errors/operation-error.js';
import { AuthService, PrismaAuthTransaction } from '../../identity/index.js';
import type { RentalTerms } from '../../policies/index.js';
import { type PeriodCode, type QuoteInput, type QuoteStore } from '../domain/quote.js';

const databasePeriod = (value: PeriodCode): TariffPeriod => value === 'three-hours' ? 'three_hours' : value;
const apiPeriod = (value: TariffPeriod): PeriodCode => value === 'three_hours' ? 'three-hours' : value;
async function now(tx: Prisma.TransactionClient): Promise<Date> {
  const [row] = await tx.$queryRaw<{ now: Date }[]>`SELECT date_trunc('milliseconds',clock_timestamp()) AS now`;
  return row.now;
}
export class PrismaQuoteStore implements QuoteStore {
  constructor(private readonly database: DatabaseService, private readonly auth: AuthService, private readonly currentTerms: Readonly<RentalTerms> | null) {}
  private result(quote: RentalQuote, serverTime: Date) {
    return { quoteId: quote.id, inventoryItemId: quote.inventoryItemId, pickupPointId: quote.pickupPointId, periodCode: apiPeriod(quote.periodCode),
      durationMinutes: quote.durationMinutes, amountMinor: quote.amountMinor, currency: quote.currency,
      termsVersion: quote.termsVersion, termsHash: quote.termsHash, termsUrl: `/api/v1/rental-quotes/${quote.id}/terms`, termsMode: 'test' as const, serverTime, expiresAt: quote.expiresAt };
  }
  async create(accessToken: string, input: QuoteInput) {
    // Rate limiter runs outside a resource transaction to avoid nested pool acquisition under locks.
    const caller = await this.auth.current(accessToken);
    await this.auth.limit('quote-create-user', caller.userId, 30, 60000);
    await reconcileExpiredItem(this.database, input.inventoryItemId);
    return this.database.getClient().$transaction(async tx => {
      const principal = await this.auth.authorize(new PrismaAuthTransaction(tx), accessToken);
      const source = await readQuoteSource(tx, input, this.currentTerms); const createdAt = await now(tx);
      const quote = await tx.rentalQuote.create({ data: { userId: principal.userId, inventoryItemId: source.item.id, productId: source.product.id, cellId: source.cell.id, pickupPointId: source.point.id,
        tariffId: source.tariff.id, tariffRevision: source.tariff.revision, periodCode: databasePeriod(input.periodCode), durationMinutes: source.tariff.durationMinutes,
        amountMinor: source.tariff.amountMinor, currency: source.tariff.currency, catalogFingerprint: source.hash, termsVersion: source.terms.version, termsHash: source.terms.hash,
        snapshot: source.snapshot, createdAt, expiresAt: new Date(+createdAt + 120000) } });
      return this.result(quote, await now(tx));
    }, { timeout: 10000 });
  }
  private async owned(tx: Prisma.TransactionClient, accessToken: string, id: string) {
    const principal = await this.auth.authorize(new PrismaAuthTransaction(tx), accessToken);
    const quote = await tx.rentalQuote.findFirst({ where: { id, userId: principal.userId } });
    if (!quote) throw new OperationError('QUOTE_NOT_FOUND');
    await tx.$queryRaw`SELECT id FROM rental_quotes WHERE id=${quote.id}::uuid FOR SHARE`;
    return quote;
  }
  read(accessToken: string, id: string) {
    return this.database.getClient().$transaction(async tx => {
      const quote = await this.owned(tx, accessToken, id);
      if (await tx.rental.findUnique({ where: { quoteId: quote.id }, select: { id: true } })) throw new OperationError('QUOTE_CONSUMED');
      if (await now(tx) >= quote.expiresAt) throw new OperationError('QUOTE_EXPIRED');
      let source;
      try { source = await readQuoteSource(tx, { inventoryItemId: quote.inventoryItemId, periodCode: apiPeriod(quote.periodCode) }, this.currentTerms); }
      catch (error) {
        if (error instanceof OperationError && error.code === 'TARIFF_UNAVAILABLE') throw new OperationError('QUOTE_STALE');
        throw error;
      }
      if (source.tariff.id !== quote.tariffId || source.tariff.revision !== quote.tariffRevision || source.hash !== quote.catalogFingerprint ||
        source.terms.version !== quote.termsVersion || source.terms.hash !== quote.termsHash) throw new OperationError('QUOTE_STALE');
      const serverTime = await now(tx);
      if (serverTime >= quote.expiresAt) throw new OperationError('QUOTE_EXPIRED');
      return this.result(quote, serverTime);
    }, { timeout: 10000 });
  }
  terms(accessToken: string, id: string) {
    return this.database.getClient().$transaction(async tx => {
      const quote = await this.owned(tx, accessToken, id);
      const snapshot = quote.snapshot as Prisma.JsonObject;
      const terms = snapshot.terms as Prisma.JsonObject;
      return { version: terms.version as string, hash: terms.hash as string, text: terms.text as string, mode: 'test' as const };
    });
  }
}
