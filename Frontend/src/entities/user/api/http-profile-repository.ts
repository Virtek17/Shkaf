import { apiRequest } from '../../../shared/api/client';
import type { AccountProfile, ProfileRepository } from '../model/user';
export type AuthorizedRequest = <T>(work: (accessToken: string) => Promise<T>) => Promise<T>;
function profile(value: unknown): AccountProfile {
  if (!value || typeof value !== 'object') throw new Error('Invalid profile response');
  const data = value as Record<string, unknown>;
  const preferences = data.preferences as Record<string, unknown> | undefined;
  if (typeof data.id !== 'string' || !data.id || typeof data.displayName !== 'string' || (data.email !== null && typeof data.email !== 'string') || typeof preferences?.rentalReminders !== 'boolean') throw new Error('Invalid profile response');
  return { id: data.id, name: data.displayName, email: data.email ?? '', reminders: preferences.rentalReminders };
}
export function createHttpProfileRepository(authorized: AuthorizedRequest): ProfileRepository {
  const request = (path: `/${string}`, body?: object) => authorized(async accessToken => {
    const controller = new AbortController(); const timer = setTimeout(() => controller.abort(), 15000);
    try {
      return profile(await apiRequest(path, { signal: controller.signal, headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
        ...(body ? { method: 'PATCH', body: JSON.stringify(body) } : {}) }));
    } finally { clearTimeout(timer); }
  });
  return {
    load: () => request('/api/v1/me'),
    save: value => request('/api/v1/me', { displayName: value.name.trim(), email: value.email.trim() || null }),
    saveReminders: enabled => request('/api/v1/me/preferences', { rentalReminders: enabled }),
  };
}
