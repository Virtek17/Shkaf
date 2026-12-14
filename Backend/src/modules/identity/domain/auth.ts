export type AuthCode = 'INVALID_REQUEST' | 'INVALID_CREDENTIALS' | 'AUTH_REQUIRED' | 'LOGIN_UNAVAILABLE' | 'SESSION_LIMIT_REACHED' | 'RATE_LIMITED' | 'DEV_AUTH_DISABLED';
export class AuthError extends Error {
  constructor(readonly code: AuthCode, readonly retryAfterSeconds?: number) { super(code); }
}
export const deadlines = { access: 10 * 60_000, idle: 30 * 86400_000, absolute: 90 * 86400_000 };
export interface Principal { userId: string; sessionId: string; roles: ('renter' | 'operator')[]; }
export interface Session {
  id: string; userId: string; identityId: string; createdAt: Date;
  absoluteExpiresAt: Date; idleExpiresAt: Date; revokedAt: Date | null;
  user: { status: string }; identity: { status: string; provider: string };
}
export interface Token {
  id: string; kind: 'access' | 'refresh'; expiresAt: Date;
  consumedAt: Date | null; revokedAt: Date | null; session: Session;
}
export interface Credential { identityId: string; userId: string; passwordHash: string; hashVersion: number; }
export interface TokenPair {
  accessToken: string; refreshToken: string; accessExpiresAt: Date; refreshExpiresAt: Date;
}
export interface NewTokens extends TokenPair { accessHash: string; refreshHash: string; }
export function sessionActive(session: Session, now: Date): boolean {
  return !session.revokedAt && session.user.status === 'active' && session.identity.status === 'active'
    && session.absoluteExpiresAt > now && session.idleExpiresAt > now;
}
export function normalizeLogin(value: unknown): string {
  if (typeof value !== 'string' || value.length > 128) throw new AuthError('INVALID_REQUEST');
  const login = value.trim().toLowerCase();
  if (!/^[a-z0-9_.-]{3,32}$/.test(login)) throw new AuthError('INVALID_REQUEST');
  return login;
}
