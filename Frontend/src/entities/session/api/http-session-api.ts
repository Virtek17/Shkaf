import { apiRequest } from '../../../shared/api/client';
import type { SessionApi, SessionTokens, SessionUser } from '../model/session';
function user(value: unknown): SessionUser {
  if (!value || typeof value !== 'object') throw new Error('Invalid session response');
  const data = value as Record<string, unknown>;
  if (typeof data.userId !== 'string' || typeof data.sessionId !== 'string' || !Array.isArray(data.roles) || data.roles.some(role => role !== 'renter' && role !== 'operator')) throw new Error('Invalid session response');
  return { userId: data.userId, sessionId: data.sessionId, roles: data.roles as SessionUser['roles'] };
}
function tokens(value: unknown): SessionTokens {
  if (!value || typeof value !== 'object') throw new Error('Invalid session response');
  const data = value as Record<string, unknown>;
  for (const key of ['accessToken', 'refreshToken']) if (typeof data[key] !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(data[key])) throw new Error('Invalid token response');
  for (const key of ['accessExpiresAt', 'refreshExpiresAt']) if (typeof data[key] !== 'string' || !Number.isFinite(Date.parse(data[key]))) throw new Error('Invalid expiry response');
  return { user: user(data.user), accessToken: data.accessToken as string, refreshToken: data.refreshToken as string, accessExpiresAt: data.accessExpiresAt as string, refreshExpiresAt: data.refreshExpiresAt as string };
}
async function request(path: `/${string}`, options: RequestInit) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);
  try { return await apiRequest<unknown>(path, { ...options, signal: controller.signal }); }
  finally { clearTimeout(timer); }
}
const post = (path: `/${string}`, body: object) => request(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
export const httpSessionApi: SessionApi = {
  async signIn(login, password, register) { return tokens(await post(`/api/v1/auth/dev/${register ? 'register' : 'login'}`, { login, password })); },
  async refresh(refreshToken) { return tokens(await post('/api/v1/auth/sessions/refresh', { refreshToken })); },
  async current(accessToken) { return user(await request('/api/v1/auth/sessions/current', { headers: { Authorization: `Bearer ${accessToken}` } })); },
  async logout(refreshToken) { await post('/api/v1/auth/sessions/logout', { refreshToken }); },
};
