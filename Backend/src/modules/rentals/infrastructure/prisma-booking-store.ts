import { reconcileExpiredItem } from './reservation-expiry.js';
import { createHash, randomUUID } from 'node:crypto';
import { DatabaseService } from '../../../database/database.service.js';
import type { Prisma } from '../../../generated/prisma/client.js';
import { OperationError } from '../../../common/errors/operation-error.js';
import { AuthService, PrismaAuthTransaction } from '../../identity/index.js';
import { createInventoryClaim } from '../../inventory/index.js';
import type { RentalTerms } from '../../policies/index.js';
import type { BookingInput, BookingResponse, BookingStore } from '../domain/booking.js';
import { readQuoteSource } from './quote-source.js';
async function clock(tx: Prisma.TransactionClient) {
  const [row] = await tx.$queryRaw<{ now: Date }[]>`SELECT date_trunc('milliseconds',clock_timestamp()) AS now`;
  return row.now;
}
function retryable(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const data = error as { code?: string; meta?: { code?: string; driverAdapterError?: { cause?: { originalCode?: string } } } };
  return data.code === 'P2034' || ['40P01', '40001'].includes(data.meta?.code ?? data.meta?.driverAdapterError?.cause?.originalCode ?? '');
}
export class PrismaBookingStore implements BookingStore {
  constructor(private readonly database: DatabaseService, private readonly auth: AuthService, private readonly terms: Readonly<RentalTerms> | null) {}
  async create(token: string, key: string, input: BookingInput): Promise<BookingResponse> {
    const caller = await this.auth.current(token);
    const quote = await this.database.getClient().rentalQuote.findFirst({ where: { id: input.quoteId, userId: caller.userId }, select: { inventoryItemId: true } });
    if (quote) await reconcileExpiredItem(this.database, quote.inventoryItemId);
    const hash = createHash('sha256').update(JSON.stringify(['create_rental', input.quoteId, input.acceptedTermsVersion, true])).digest('hex');
    for (let attempt = 0; ; attempt++) {
      try { return await this.transaction(token, key, hash, input); }
      catch (error) { if (!retryable(error) || attempt >= 2) throw error; }
    }
  }
  private transaction(token: string, key: string, hash: string, input: BookingInput) {
    return this.database.getClient().$transaction(async tx => {
      // Identity takes the user lock first; same-user keys serialize before insertion.
      const principal = await this.auth.authorize(new PrismaAuthTransaction(tx), token);
      const where = { userId_operation_idempotencyKey: { userId: principal.userId, operation: 'create_rental' as const, idempotencyKey: key } };
      const previous = await tx.rentalRequest.findUnique({ where });
      if (previous) {
        if (previous.requestHash !== hash) throw new OperationError('IDEMPOTENCY_CONFLICT');
        return { httpStatus: previous.httpStatus!, body: previous.responseBody as Record<string, unknown> };
      }
      const request = await tx.rentalRequest.create({ data: { userId: principal.userId, operation: 'create_rental', idempotencyKey: key, requestHash: hash, createdAt: await clock(tx) } });
      let quote; let source;
      // Persist read-side business refusals only; SQL/write failures roll the complete transaction back.
      try {
        quote = await tx.rentalQuote.findFirst({ where: { id: input.quoteId, userId: principal.userId } });
        if (!quote) throw new OperationError('QUOTE_NOT_FOUND');
        await tx.$queryRaw`SELECT id FROM rental_quotes WHERE id=${quote.id}::uuid FOR UPDATE`;
        if (await tx.rental.findUnique({ where: { quoteId: quote.id }, select: { id: true } })) throw new OperationError('QUOTE_CONSUMED');
        if (await clock(tx) >= quote.expiresAt) throw new OperationError('QUOTE_EXPIRED');
        if (input.acceptedTermsVersion !== quote.termsVersion) throw new OperationError('TERMS_MISMATCH');
        try { source = await readQuoteSource(tx, { inventoryItemId: quote.inventoryItemId, periodCode: quote.periodCode === 'three_hours' ? 'three-hours' : quote.periodCode }, this.terms, true); }
        catch (error) { if (error instanceof OperationError && error.code === 'TARIFF_UNAVAILABLE') throw new OperationError('QUOTE_STALE'); throw error; }
        if (source.tariff.id !== quote.tariffId || source.tariff.revision !== quote.tariffRevision || source.hash !== quote.catalogFingerprint ||
            source.terms.version !== quote.termsVersion || source.terms.hash !== quote.termsHash) throw new OperationError('QUOTE_STALE');
        if (await clock(tx) >= quote.expiresAt) throw new OperationError('QUOTE_EXPIRED');
      } catch (error) {
        if (!(error instanceof OperationError) || error.code === 'SERVICE_UNAVAILABLE') throw error;
        return this.reject(tx, request.id, error.code);
      }
      const now = await clock(tx);
      if (now >= quote.expiresAt) return this.reject(tx, request.id, 'QUOTE_EXPIRED');
      const rental = await tx.rental.create({ data: {
        quoteId: quote.id, userId: principal.userId, inventoryItemId: quote.inventoryItemId, productId: quote.productId, cellId: quote.cellId, pickupPointId: quote.pickupPointId,
        periodCode: quote.periodCode, durationMinutes: quote.durationMinutes, amountMinor: quote.amountMinor, currency: quote.currency,
        termsVersion: quote.termsVersion, termsHash: quote.termsHash, termsAcceptedAt: now, snapshotVersion: quote.snapshotVersion, snapshot: quote.snapshot as Prisma.InputJsonObject,
        reservedAt: now, reservationExpiresAt: new Date(+now + 300000), createdAt: now, updatedAt: now,
      } });
      await createInventoryClaim(tx, { rentalId: rental.id, inventoryItemId: rental.inventoryItemId, cellId: rental.cellId, createdAt: now });
      await tx.rentalJob.create({ data: { rentalId: rental.id, kind: 'reservation_expire', expectedVersion: 1, expectedDeadline: rental.reservationExpiresAt, runAt: rental.reservationExpiresAt, maxAttempts: 5 } });
      await tx.rentalEvent.create({ data: { rentalId: rental.id, sequence: 1, type: 'reservation_created', toStatus: 'reserved', actorKind: 'user', actorUserId: principal.userId, occurredAt: now, effectiveAt: now, requestId: request.id } });
      const body = { rentalId: rental.id, status: rental.status, inventoryItemId: rental.inventoryItemId, pickupPointId: rental.pickupPointId,
        periodCode: rental.periodCode === 'three_hours' ? 'three-hours' : rental.periodCode, durationMinutes: rental.durationMinutes, amountMinor: rental.amountMinor, currency: rental.currency,
        termsVersion: rental.termsVersion, reservedAt: now.toISOString(), reservationExpiresAt: rental.reservationExpiresAt.toISOString(), pickupExpiresAt: null, startedAt: null, dueAt: null, serverTime: now.toISOString() };
      await tx.rentalRequest.update({ where: { id: request.id }, data: { rentalId: rental.id, outcome: 'succeeded', httpStatus: 201, responseBody: body, completedAt: await clock(tx) } });
      return { httpStatus: 201, body };
    }, { timeout: 15000 });
  }
  private async reject(tx: Prisma.TransactionClient, requestId: string, code: string): Promise<BookingResponse> {
    const httpStatus = ['QUOTE_NOT_FOUND', 'PRODUCT_NOT_FOUND'].includes(code) ? 404 : code === 'QUOTE_EXPIRED' ? 410 : 409;
    const body = { code, message: bookingMessages[code] ?? 'Оформление недоступно.', requestId: randomUUID() };
    await tx.rentalRequest.update({ where: { id: requestId }, data: { outcome: 'rejected', httpStatus, responseBody: body, completedAt: await clock(tx) } });
    return { httpStatus, body };
  }
}
const bookingMessages: Record<string, string> = {
  QUOTE_NOT_FOUND: 'Предложение не найдено.', PRODUCT_NOT_FOUND: 'Вещь не найдена.', ITEM_UNAVAILABLE: 'Вещь сейчас недоступна.',
  QUOTE_EXPIRED: 'Предложение истекло. Запросите новое.', QUOTE_STALE: 'Условия изменились. Запросите новое предложение.',
  TERMS_MISMATCH: 'Подтвердите версию условий предложения.', QUOTE_CONSUMED: 'По предложению уже создана аренда.',
};
