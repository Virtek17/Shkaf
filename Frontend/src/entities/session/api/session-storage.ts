import * as SecureStore from 'expo-secure-store';
import { getApiBaseUrl } from '../../../shared/config/environment';
import type { SessionStorage } from '../model/session';
// Bind persisted credentials to the configured API: never send them to a different server.
const key = () => `beri.session.${Array.from(getApiBaseUrl()).map(char => char.charCodeAt(0).toString(16)).join('')}`;
export const sessionStorage: SessionStorage = {
  async read() {
    const raw = await SecureStore.getItemAsync(key());
    if (!raw) return null;
    try {
      const value = JSON.parse(raw);
      if (!value || typeof value.refreshToken !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(value.refreshToken) || (value.revoke !== undefined && value.revoke !== true)) throw new Error('Invalid saved session');
      return { refreshToken: value.refreshToken, ...(value.revoke ? { revoke: true } : {}) };
    } catch {
      await SecureStore.deleteItemAsync(key());
      return null;
    }
  },
  async write(value) {
    if (value) await SecureStore.setItemAsync(key(), JSON.stringify(value), { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY });
    else await SecureStore.deleteItemAsync(key());
  },
};
