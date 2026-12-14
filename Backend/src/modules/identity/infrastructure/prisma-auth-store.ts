import { randomUUID } from 'node:crypto';
import { DatabaseService } from '../../../database/database.service.js';
import type { Prisma } from '../../../generated/prisma/client.js';
import { registerRenter } from '../../users/index.js';
import { AuthError, deadlines, type Credential, type NewTokens, type Session, type Token } from '../domain/auth.js';
import type { AuthStore, AuthTransaction } from '../domain/ports.js';

const sessionInclude = { user: { select: { status: true } }, identity: { select: { status: true, provider: true } } } as const;
async function credential(tx: Prisma.TransactionClient, login: string): Promise<Credential | null> {
  const identity = await tx.authIdentity.findUnique({ where: { provider_subject: { provider: 'dev_password', subject: login } }, include: { passwordCredential: true } });
  return identity?.passwordCredential ? { identityId: identity.id, userId: identity.userId, passwordHash: identity.passwordCredential.passwordHash, hashVersion: identity.passwordCredential.hashVersion } : null;
}
export class PrismaAuthTransaction implements AuthTransaction {
  constructor(private readonly tx: Prisma.TransactionClient) {}
  async lockUser(userId: string) {
    await this.tx.$queryRaw`SELECT id FROM users WHERE id = ${userId}::uuid FOR UPDATE`;
  }
  async lockAuthorization(token: Token) {
    await this.tx.$queryRaw`SELECT id FROM auth_sessions WHERE id = ${token.session.id}::uuid FOR SHARE`;
    await this.tx.$queryRaw`SELECT id FROM auth_identities WHERE id = ${token.session.identityId}::uuid FOR SHARE`;
    await this.tx.$queryRaw`SELECT id FROM session_tokens WHERE id = ${token.id}::uuid FOR SHARE`;
  }
  credential(login: string) { return credential(this.tx, login); }
  async register(login: string, passwordHash: string) {
    // Unique provider+subject arbitrates concurrent registrations; outer transaction rolls back the loser.
    const userId = await registerRenter(this.tx, login);
    const identity = await this.tx.authIdentity.create({ data: { userId, provider: 'dev_password', subject: login,
      passwordCredential: { create: { passwordHash, hashVersion: 1 } } } });
    return { identityId: identity.id, userId, passwordHash, hashVersion: 1 };
  }
  async identityActive(value: Credential) {
    return !!await this.tx.authIdentity.findFirst({ where: { id: value.identityId, status: 'active', user: { status: 'active' } } });
  }
  activeSessionCount(userId: string, now: Date) {
    return this.tx.authSession.count({ where: { userId, revokedAt: null, absoluteExpiresAt: { gt: now }, idleExpiresAt: { gt: now }, identity: { status: 'active' } } });
  }
  async createSession(value: Credential, now: Date, tokens: NewTokens) {
    const session = await this.tx.authSession.create({ data: { userId: value.userId, identityId: value.identityId, createdAt: now, lastRefreshedAt: now,
      absoluteExpiresAt: new Date(+now + deadlines.absolute), idleExpiresAt: tokens.refreshExpiresAt }, include: sessionInclude });
    await this.insertTokens(session.id, now, tokens);
    return session;
  }
  token(tokenHash: string) {
    return this.tx.sessionToken.findUnique({ where: { tokenHash }, include: { session: { include: sessionInclude } } });
  }
  private async insertTokens(sessionId: string, now: Date, tokens: NewTokens) {
    await this.tx.sessionToken.create({ data: { sessionId, kind: 'access', tokenHash: tokens.accessHash, issuedAt: now, expiresAt: tokens.accessExpiresAt } });
    return this.tx.sessionToken.create({ data: { sessionId, kind: 'refresh', tokenHash: tokens.refreshHash, issuedAt: now, expiresAt: tokens.refreshExpiresAt } });
  }
  async rotate(token: Token, now: Date, tokens: NewTokens) {
    await this.tx.sessionToken.update({ where: { id: token.id }, data: { consumedAt: now } });
    await this.tx.authSession.update({ where: { id: token.session.id }, data: { lastRefreshedAt: now, idleExpiresAt: tokens.refreshExpiresAt } });
    const replacement = await this.insertTokens(token.session.id, now, tokens);
    await this.tx.sessionToken.update({ where: { id: token.id }, data: { replacedByTokenId: replacement.id } });
  }
  async revoke(session: Session, now: Date, reason: string, all: boolean) {
    await this.tx.authSession.updateMany({ where: { ...(all ? { userId: session.userId } : { id: session.id }), revokedAt: null }, data: { revokedAt: now, revokeReason: reason } });
  }
  async principal(session: Session) {
    const grants = await this.tx.userRoleGrant.findMany({ where: { userId: session.userId, revokedAt: null }, select: { role: true } });
    return { userId: session.userId, sessionId: session.id, roles: grants.map(grant => grant.role) };
  }
  async audit(action: string, outcome: string, session?: Session) {
    await this.tx.identityAuditEvent.create({ data: { action, outcome, actorKind: session ? 'user' : 'system', actorUserId: session?.userId,
      targetUserId: session?.userId, identityId: session?.identityId, sessionId: session?.id } });
  }
}
export class PrismaAuthStore implements AuthStore {
  constructor(private readonly database: DatabaseService) {}
  async transaction<T>(work: (tx: AuthTransaction) => Promise<T>): Promise<T> {
    try { return await this.database.getClient().$transaction(tx => work(new PrismaAuthTransaction(tx)), { timeout: 10_000 }); }
    catch (error) {
      if (error && typeof error === 'object' && 'code' in error && error.code === 'P2002') throw new AuthError('LOGIN_UNAVAILABLE');
      throw error;
    }
  }
  credential(login: string) { return credential(this.database.getClient(), login); }
  async takeLimit(scope: string, keyHash: string, limit: number, windowMs: number): Promise<number> {
    const now = Date.now();
    const windowStartedAt = new Date(Math.floor(now / windowMs) * windowMs);
    const expiresAt = new Date(+windowStartedAt + windowMs);
    await this.database.getClient().authRateLimitBucket.deleteMany({ where: { expiresAt: { lte: new Date(now) } } });
    const rows = await this.database.getClient().$queryRaw<{ request_count: number }[]>`
      INSERT INTO auth_rate_limit_buckets (id, scope, key_hash, window_started_at, request_count, expires_at)
      VALUES (${randomUUID()}::uuid, ${scope}, ${keyHash}, ${windowStartedAt}, 1, ${expiresAt})
      ON CONFLICT (scope, key_hash, window_started_at) DO UPDATE
      SET request_count = auth_rate_limit_buckets.request_count + 1 RETURNING request_count`;
    return rows[0].request_count > limit ? Math.max(1, Math.ceil((+expiresAt - now) / 1000)) : 0;
  }
}
