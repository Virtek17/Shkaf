import type { Credential, NewTokens, Principal, Session, Token } from './auth.js';
export interface AuthTransaction {
  lockUser(userId: string): Promise<void>;
  lockAuthorization(token: Token): Promise<void>;
  credential(login: string): Promise<Credential | null>;
  register(login: string, passwordHash: string): Promise<Credential>;
  identityActive(credential: Credential): Promise<boolean>;
  activeSessionCount(userId: string, now: Date): Promise<number>;
  createSession(credential: Credential, now: Date, tokens: NewTokens): Promise<Session>;
  token(hash: string): Promise<Token | null>;
  rotate(token: Token, now: Date, tokens: NewTokens): Promise<void>;
  revoke(session: Session, now: Date, reason: string, all: boolean): Promise<void>;
  principal(session: Session): Promise<Principal>;
  audit(action: string, outcome: string, session?: Session): Promise<void>;
}
export interface AuthStore {
  transaction<T>(work: (tx: AuthTransaction) => Promise<T>): Promise<T>;
  credential(login: string): Promise<Credential | null>;
  takeLimit(scope: string, keyHash: string, limit: number, windowMs: number): Promise<number>;
}
export interface AuthCrypto {
  hashPassword(password: string): Promise<string>;
  verifyPassword(password: string, credential: Credential | null): Promise<boolean>;
  hashToken(token: string): string;
  rateKey(value: string): string;
  tokens(now: Date, absoluteExpiresAt: Date): NewTokens;
}
