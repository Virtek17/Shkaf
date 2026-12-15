import type { Prisma, RentalQuote } from '../../../generated/prisma/client.js';
import { createInventoryClaim } from '../../inventory/index.js';
import type { RentalTerms } from '../../policies/index.js';
import type { BookingReply, BookingTransaction, LockedQuote } from '../application/booking-ports.js';
import type { Reservation, ReservationWindow } from '../domain/booking.js';
import { readQuoteSource } from './quote-source.js';
import { expiryClock } from './reservation-expiry.js';

function isReplyBody(value: Prisma.JsonValue): value is BookingReply['body'] {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    && Object.values(value).every(field => field === null || typeof field === 'string' || typeof field === 'number');
}

export class PrismaBookingTransaction implements BookingTransaction {
  constructor(
    private readonly tx: Prisma.TransactionClient,
    private readonly userId: string,
    private readonly terms: Readonly<RentalTerms> | null,
  ) {}

  now() {
    return expiryClock(this.tx);
  }

  async previous(key: string) {
    const previous = await this.tx.rentalRequest.findUnique({
      where: { userId_operation_idempotencyKey: {
        userId: this.userId, operation: 'create_rental', idempotencyKey: key,
      } },
      select: { requestHash: true, httpStatus: true, responseBody: true },
    });
    if (!previous) return null;
    const { requestHash, httpStatus, responseBody } = previous;
    if (httpStatus === null || !isReplyBody(responseBody)) throw new Error('INVALID_BOOKING_REPLY');
    return { hash: requestHash, reply: { httpStatus, body: responseBody } };
  }

  async begin(key: string, hash: string): Promise<string> {
    const request = await this.tx.rentalRequest.create({
      data: {
        userId: this.userId, operation: 'create_rental', idempotencyKey: key,
        requestHash: hash, createdAt: await this.now(),
      },
      select: { id: true },
    });
    return request.id;
  }

  async lockQuote(id: string): Promise<LockedQuote | null> {
    const quote = await this.tx.rentalQuote.findFirst({ where: { id, userId: this.userId } });
    if (!quote) return null;
    await this.tx.$queryRaw`SELECT id FROM rental_quotes WHERE id=${quote.id}::uuid FOR UPDATE`;
    const existing = await this.tx.rental.findUnique({ where: { quoteId: id }, select: { id: true } });
    return {
      quote,
      consumed: existing !== null,
      currentSource: () => readQuoteSource(this.tx, {
        inventoryItemId: quote.inventoryItemId,
        periodCode: quote.periodCode === 'three_hours' ? 'three-hours' : quote.periodCode,
      }, this.terms, true),
      reserve: (requestId, window) => this.reserve(quote, requestId, window),
    };
  }

  private async reserve(quote: RentalQuote, requestId: string, window: ReservationWindow): Promise<Reservation> {
    const { reservedAt, reservationExpiresAt } = window;
    const rental = await this.tx.rental.create({ data: {
      quoteId: quote.id, userId: this.userId, inventoryItemId: quote.inventoryItemId,
      productId: quote.productId, cellId: quote.cellId, pickupPointId: quote.pickupPointId,
      periodCode: quote.periodCode, durationMinutes: quote.durationMinutes,
      amountMinor: quote.amountMinor, currency: quote.currency,
      termsVersion: quote.termsVersion, termsHash: quote.termsHash, termsAcceptedAt: reservedAt,
      snapshotVersion: quote.snapshotVersion, snapshot: quote.snapshot as Prisma.InputJsonObject,
      reservedAt, reservationExpiresAt, createdAt: reservedAt, updatedAt: reservedAt,
    } });
    await createInventoryClaim(this.tx, {
      rentalId: rental.id, inventoryItemId: rental.inventoryItemId, cellId: rental.cellId, createdAt: reservedAt,
    });
    await this.tx.rentalJob.create({ data: {
      rentalId: rental.id, kind: 'reservation_expire', expectedVersion: rental.version,
      expectedDeadline: rental.reservationExpiresAt, runAt: rental.reservationExpiresAt, maxAttempts: 5,
    } });
    await this.tx.rentalEvent.create({ data: {
      rentalId: rental.id, sequence: 1, type: 'reservation_created', toStatus: 'reserved',
      actorKind: 'user', actorUserId: this.userId, occurredAt: reservedAt, effectiveAt: reservedAt, requestId,
    } });
    return {
      rentalId: rental.id, inventoryItemId: rental.inventoryItemId, pickupPointId: rental.pickupPointId,
      periodCode: rental.periodCode === 'three_hours' ? 'three-hours' : rental.periodCode,
      durationMinutes: rental.durationMinutes, amountMinor: rental.amountMinor, currency: rental.currency,
      termsVersion: rental.termsVersion, reservedAt: rental.reservedAt, reservationExpiresAt: rental.reservationExpiresAt,
    };
  }

  async complete(requestId: string, reply: BookingReply, rentalId: string | null) {
    await this.tx.rentalRequest.update({
      where: { id: requestId },
      data: {
        outcome: rentalId === null ? 'rejected' : 'succeeded', rentalId,
        httpStatus: reply.httpStatus, responseBody: reply.body, completedAt: await this.now(),
      },
    });
  }
}
