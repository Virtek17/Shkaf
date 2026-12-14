import { getApiBaseUrl } from '../../../shared/config/environment';
import { paymentIntent, type PaymentStorage } from './payment-api';
export function paymentStorage(userId: string, rentalId: string): PaymentStorage {
  const key='beri.payment.'+JSON.stringify([getApiBaseUrl(),userId,rentalId]);
  return {
    async read(){const value=localStorage.getItem(key);return value?paymentIntent(JSON.parse(value),rentalId):null;},
    async write(value){localStorage.setItem(key,JSON.stringify(paymentIntent(value,rentalId)));},
  };
}
