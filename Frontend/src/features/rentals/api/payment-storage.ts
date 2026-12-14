import * as SecureStore from 'expo-secure-store';
import { getApiBaseUrl } from '../../../shared/config/environment';
import { paymentIntent, type PaymentStorage } from './payment-api';
export function paymentStorage(userId: string, rentalId: string): PaymentStorage {
  const key = 'beri.payment.' + Array.from(JSON.stringify([getApiBaseUrl(),userId,rentalId])).map(c=>c.charCodeAt(0).toString(16).padStart(4,'0')).join('');
  return {
    async read() { const value=await SecureStore.getItemAsync(key);return value?paymentIntent(JSON.parse(value),rentalId):null; },
    async write(value) { await SecureStore.setItemAsync(key,JSON.stringify(paymentIntent(value,rentalId)),{keychainAccessible:SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY}); },
  };
}
