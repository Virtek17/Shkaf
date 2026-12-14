import { AuthError, normalizeLogin } from '../domain/auth.js';
export function bodyObject(value: unknown, keys: string[]): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value) || Object.keys(value).some(key => !keys.includes(key))) throw new AuthError('INVALID_REQUEST');
  return value as Record<string, unknown>;
}
export function credentials(value: unknown) {
  const body = bodyObject(value, ['login', 'password']);
  const login = normalizeLogin(body.login);
  if (typeof body.password !== 'string' || [...body.password].length < 12 || [...body.password].length > 128 || Buffer.byteLength(body.password) > 512) throw new AuthError('INVALID_REQUEST');
  return { login, password: body.password };
}
export function token(value: unknown): string {
  if (typeof value !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(value)) throw new AuthError('AUTH_REQUIRED');
  return value;
}
export function bearer(value: unknown): string {
  if (typeof value !== 'string' || !value.startsWith('Bearer ')) throw new AuthError('AUTH_REQUIRED');
  return token(value.slice(7));
}
