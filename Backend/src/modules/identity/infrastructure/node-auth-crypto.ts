import { createHash, createHmac, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { AuthError, deadlines, type Credential } from '../domain/auth.js';
import type { AuthCrypto } from '../domain/ports.js';

const prefix = 'scrypt-v1';
// OWASP scrypt profile: N=2^15, r=8, p=3. Bound concurrent work per process.
function derive(password: string, salt: Buffer): Promise<Buffer> {
  return new Promise((resolve, reject) => scrypt(password, salt, 64, { N: 32768, r: 8, p: 3, maxmem: 40 * 1024 * 1024 }, (error, key) => error ? reject(error) : resolve(key)));
}
export class NodeAuthCrypto implements AuthCrypto {
  private running = 0;
  constructor(private readonly secret: string) {}
  private async bounded<T>(work: () => Promise<T>): Promise<T> {
    if (this.running >= 4) throw new AuthError('RATE_LIMITED', 1);
    this.running++;
    try { return await work(); } finally { this.running--; }
  }
  hashPassword(password: string): Promise<string> {
    return this.bounded(async () => {
      const salt = randomBytes(16);
      return `${prefix}$${salt.toString('hex')}$${(await derive(password, salt)).toString('hex')}`;
    });
  }
  verifyPassword(password: string, credential: Credential | null): Promise<boolean> {
    return this.bounded(async () => {
      const parts = credential?.passwordHash.split('$');
      const valid = credential?.hashVersion === 1 && parts?.length === 3 && parts[0] === prefix
        && /^[a-f0-9]{32}$/.test(parts[1]) && /^[a-f0-9]{128}$/.test(parts[2]);
      // Missing/unsupported credential still pays the same KDF cost.
      const actual = await derive(password, valid ? Buffer.from(parts[1], 'hex') : Buffer.alloc(16));
      return timingSafeEqual(actual, valid ? Buffer.from(parts[2], 'hex') : Buffer.alloc(64)) && !!valid;
    });
  }
  hashToken(token: string): string { return createHash('sha256').update(token).digest('hex'); }
  rateKey(value: string): string { return createHmac('sha256', this.secret).update(value).digest('hex'); }
  tokens(now: Date, absoluteExpiresAt: Date) {
    const accessToken = randomBytes(32).toString('base64url');
    const refreshToken = randomBytes(32).toString('base64url');
    return { accessToken, refreshToken, accessHash: this.hashToken(accessToken), refreshHash: this.hashToken(refreshToken),
      accessExpiresAt: new Date(Math.min(+now + deadlines.access, +absoluteExpiresAt)),
      refreshExpiresAt: new Date(Math.min(+now + deadlines.idle, +absoluteExpiresAt)) };
  }
}
