import * as SecureStore from 'expo-secure-store';
import { getApiBaseUrl } from '../../../shared/config/environment';
import { pending, type Pending } from './rental-api';
const key = (user: string) => 'beri.booking.' + Array.from(getApiBaseUrl() + user).map(c => c.charCodeAt(0).toString(16)).join('');
export const bookingStorage = {
  async read(user: string): Promise<Pending | null> { const raw = await SecureStore.getItemAsync(key(user)); return raw ? pending(JSON.parse(raw)) : null; },
  async write(user: string, value: Pending | null) { if (value) await SecureStore.setItemAsync(key(user), JSON.stringify(pending(value))); else await SecureStore.deleteItemAsync(key(user)); },
};
