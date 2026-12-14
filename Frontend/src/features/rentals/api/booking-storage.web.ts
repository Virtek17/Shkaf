import { getApiBaseUrl } from '../../../shared/config/environment';
import { pending, type Pending } from './rental-api';
const key = (user: string) => 'beri.booking.' + getApiBaseUrl() + '.' + user;
// No credentials or profile are stored: only the accepted request needed for safe replay.
export const bookingStorage = {
  async read(user: string): Promise<Pending | null> { const raw = localStorage.getItem(key(user)); return raw ? pending(JSON.parse(raw)) : null; },
  async write(user: string, value: Pending | null) { if (value) localStorage.setItem(key(user), JSON.stringify(pending(value))); else localStorage.removeItem(key(user)); },
};
