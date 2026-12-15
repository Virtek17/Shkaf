import { randomUUID } from 'node:crypto';
import { operationErrors } from '../../../common/http/operation-errors.js';
import type { BookingPresenter } from '../application/booking-ports.js';

export const bookingPresenter: BookingPresenter = {
  created(reservation) {
    const reservedAt = reservation.reservedAt.toISOString();
    return {
      httpStatus: 201,
      body: {
        rentalId: reservation.rentalId, status: 'reserved',
        inventoryItemId: reservation.inventoryItemId, pickupPointId: reservation.pickupPointId,
        periodCode: reservation.periodCode, durationMinutes: reservation.durationMinutes,
        amountMinor: reservation.amountMinor, currency: reservation.currency, termsVersion: reservation.termsVersion,
        reservedAt, reservationExpiresAt: reservation.reservationExpiresAt.toISOString(),
        pickupExpiresAt: null, startedAt: null, dueAt: null, serverTime: reservedAt,
      },
    };
  },
  rejected(code) {
    const { status, message } = operationErrors[code];
    return { httpStatus: status, body: { code, message, requestId: randomUUID() } };
  },
};
