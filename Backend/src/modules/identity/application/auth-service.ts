import { AuthError, deadlines, sessionActive, type NewTokens, type TokenPair, type Session } from '../domain/auth.js';
import type { AuthCrypto, AuthStore, AuthTransaction } from '../domain/ports.js';

function publicTokens(tokens: NewTokens): TokenPair {
  return { accessToken: tokens.accessToken, refreshToken: tokens.refreshToken, accessExpiresAt: tokens.accessExpiresAt, refreshExpiresAt: tokens.refreshExpiresAt };
}
export class AuthService {
  constructor(private readonly store: AuthStore, private readonly crypto: AuthCrypto, private readonly devEnabled: boolean) {}
  private enabled() { if (!this.devEnabled) throw new AuthError('DEV_AUTH_DISABLED'); }
  private active(session: Session, now: Date) {
    return sessionActive(session, now) && (session.identity.provider !== 'dev_password' || this.devEnabled);
  }
  async limit(scope: string, key: string, limit: number, windowMs: number) {
    const retry = await this.store.takeLimit(scope, this.crypto.rateKey(key), limit, windowMs);
    if (retry) throw new AuthError('RATE_LIMITED', retry);
  }
  async signIn(login: string, password: string, register: boolean, ip: string) {
    this.enabled();
    await this.limit('credentials-ip', ip, 30, 15 * 60_000);
    await this.limit('credentials-login', login, 10, 15 * 60_000);
    const credential = register ? null : await this.store.credential(login);
    const hash = register ? await this.crypto.hashPassword(password) : null;
    if (!register && !await this.crypto.verifyPassword(password, credential)) {
      await this.store.transaction(tx => tx.audit('login', 'invalid_credentials'));
      throw new AuthError('INVALID_CREDENTIALS');
    }
    return this.store.transaction(async tx => {
      let current = register ? await tx.register(login, hash!) : await tx.credential(login);
      if (!current) throw new AuthError('INVALID_CREDENTIALS');
      await tx.lockUser(current.userId);
      if (!register) current = await tx.credential(login);
      // Recheck credential after locking: a concurrent credential change cannot authenticate an old password.
      if (!current || !await tx.identityActive(current) || (!register && current.passwordHash !== credential?.passwordHash)) throw new AuthError('INVALID_CREDENTIALS');
      const now = new Date();
      if (await tx.activeSessionCount(current.userId, now) >= 3) throw new AuthError('SESSION_LIMIT_REACHED');
      const tokens = this.crypto.tokens(now, new Date(+now + deadlines.absolute));
      const session = await tx.createSession(current, now, tokens);
      await tx.audit(register ? 'register' : 'login', 'success', session);
      return { user: await tx.principal(session), ...publicTokens(tokens) };
    });
  }
  async refresh(value: string, ip: string) {
    await this.limit('refresh-ip', ip, 120, 60_000);
    // Return an error marker to commit replay revocation before throwing outside the transaction.
    const result = await this.store.transaction(async tx => {
      let token = await tx.token(this.crypto.hashToken(value));
      if (!token || token.kind !== 'refresh') return null;
      await tx.lockUser(token.session.userId);
      token = await tx.token(this.crypto.hashToken(value));
      const now = new Date();
      if (!token || !this.active(token.session, now) || token.revokedAt) return null;
      if (token.consumedAt) {
        await tx.revoke(token.session, now, 'refresh_replay', false);
        await tx.audit('refresh_replay', 'revoked', token.session);
        return null;
      }
      if (token.expiresAt <= now) return null;
      const tokens = this.crypto.tokens(now, token.session.absoluteExpiresAt);
      await tx.rotate(token, now, tokens);
      await tx.audit('refresh', 'success', token.session);
      return { user: await tx.principal(token.session), ...publicTokens(tokens) };
    });
    if (!result) throw new AuthError('AUTH_REQUIRED');
    return result;
  }
  async current(value: string) {
    return this.store.transaction(tx => this.authorize(tx, value));
  }
  /** Called inside the resource transaction: logout/blocking cannot race past the write. */
  async authorize(tx: AuthTransaction, value: string) {
    const hash = this.crypto.hashToken(value);
    let token = await tx.token(hash);
    if (!token || token.kind !== 'access') throw new AuthError('AUTH_REQUIRED');
    await tx.lockUser(token.session.userId);
    await tx.lockAuthorization(token);
    token = await tx.token(hash);
    const now = new Date();
    if (!token || token.kind !== 'access' || token.revokedAt || token.expiresAt <= now || !this.active(token.session, now)) throw new AuthError('AUTH_REQUIRED');
    return tx.principal(token.session);
  }
  async logout(value: string, all: boolean, refresh = false) {
    const ok = await this.store.transaction(async tx => {
      let token = await tx.token(this.crypto.hashToken(value));
      if (!token || token.kind !== (refresh ? 'refresh' : 'access')) return false;
      await tx.lockUser(token.session.userId);
      token = await tx.token(this.crypto.hashToken(value));
      const now = new Date();
      if (!token || !this.active(token.session, now) || token.revokedAt || token.consumedAt || token.expiresAt <= now) return false;
      await tx.revoke(token.session, now, all ? 'logout_all' : 'logout', all);
      await tx.audit(all ? 'logout_all' : 'logout', 'success', token.session);
      return true;
    });
    if (all && !ok) throw new AuthError('AUTH_REQUIRED');
  }
}
