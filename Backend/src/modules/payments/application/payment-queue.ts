import type { PaymentDelivery } from '../domain/test-payment.js';

export interface DeliveryLease {
  readonly id: string;
  readonly owner: string;
  readonly token: number;
}

// Delivery status is independent of the payment outcome (success, rejected or unknown).
export type DeliveryStatus = 'delivered' | 'failed';

export interface PaymentQueue {
  claim(owner: string): Promise<DeliveryLease | null>;
  /** A superseded or expired lease can no longer start a delivery. */
  load(lease: DeliveryLease): Promise<PaymentDelivery | null>;
  /** Completing an expired or superseded lease has no effect. */
  complete(lease: DeliveryLease, status: DeliveryStatus): Promise<void>;
}
