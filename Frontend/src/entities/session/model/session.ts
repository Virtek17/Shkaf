export interface SessionUser { userId: string; sessionId: string; roles: ('renter' | 'operator')[]; }
export interface SessionTokens { user: SessionUser; accessToken: string; refreshToken: string; accessExpiresAt: string; refreshExpiresAt: string; }
export interface SavedSession { refreshToken: string; revoke?: boolean; }
export interface SessionStorage {
  read(): Promise<SavedSession | null>;
  write(value: SavedSession | null): Promise<void>;
}
export interface SessionApi {
  signIn(login: string, password: string, register: boolean): Promise<SessionTokens>;
  refresh(token: string): Promise<SessionTokens>;
  current(token: string): Promise<SessionUser>;
  logout(token: string): Promise<void>;
}
export interface SessionState {
  status: 'loading' | 'guest' | 'authenticated' | 'unavailable';
  user: SessionUser | null;
  message?: string;
}
