export interface ReservationDeadline { status: string; paymentState: string; reservationExpiresAt: Date; pickupExpiresAt?: Date | null; }
export function expiryDecision(rental: ReservationDeadline, now: Date): 'expired' | 'review' | null {
  if (rental.status === 'waiting_pickup' && rental.pickupExpiresAt && now >= rental.pickupExpiresAt) return 'review';
  if (rental.status !== 'reserved' || now < rental.reservationExpiresAt) return null;
  if (rental.paymentState === 'none' || rental.paymentState === 'rejected') return 'expired';
  return 'review';
}
export interface ExpiryLease { id: string; rentalId: string; owner: string; token: number; }
export type ExpiryResult = 'expired' | 'review' | 'obsolete' | 'lost';
export interface ExpiryQueue {
  claim(owner: string): Promise<ExpiryLease | null>;
  process(lease: ExpiryLease): Promise<ExpiryResult>;
  fail(lease: ExpiryLease): Promise<void>;
}
