import { ApiError } from '../../../shared/api/client';
import type { SavedSession, SessionApi, SessionState, SessionStorage, SessionTokens } from './session';

export function authMessage(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.code === 'INVALID_CREDENTIALS') return 'Неверный логин или пароль.';
    if (error.code === 'LOGIN_UNAVAILABLE') return 'Этот логин уже занят.';
    if (error.code === 'SESSION_LIMIT_REACHED') return 'Уже открыты три сессии. Выйдите из аккаунта на другом устройстве.';
    if (error.status === 429) return `Слишком много попыток. Повторите позже${error.retryAfterSeconds ? `, через ${error.retryAfterSeconds} сек.` : '.'}`;
    if (error.code === 'DEV_AUTH_DISABLED') return 'Вход по паролю отключён на сервере.';
  }
  return 'Не удалось подключиться или сохранить сессию. Повторите попытку.';
}
const denied = (error: unknown) => error instanceof ApiError && error.status === 401;

/** One queue per app: refresh, logout and login cannot overwrite one another. */
export class SessionController {
  private state: SessionState = { status: 'loading', user: null };
  private tokens: SessionTokens | null = null;
  private queue: Promise<unknown> = Promise.resolve();
  private listeners = new Set<() => void>();
  constructor(private readonly api: SessionApi, private readonly storage: SessionStorage) {}
  getSnapshot = () => this.state;
  subscribe = (listener: () => void) => { this.listeners.add(listener); return () => { this.listeners.delete(listener); }; };
  private publish(state: SessionState) { this.state = state; this.listeners.forEach(listener => listener()); }
  private serial<T>(work: () => Promise<T>): Promise<T> {
    const result = this.queue.then(work);
    this.queue = result.catch(() => undefined);
    return result;
  }
  private async accept(tokens: SessionTokens) {
    try { await this.storage.write({ refreshToken: tokens.refreshToken }); }
    catch (error) {
      this.tokens = null;
      this.publish({ status: 'unavailable', user: null, message: authMessage(error) });
      // Never publish a session whose rotated refresh could not be saved.
      try { await this.api.logout(tokens.refreshToken); } catch { /* User will need to sign in again. */ }
      throw error;
    }
    this.tokens = tokens;
    this.publish({ status: 'authenticated', user: tokens.user });
  }
  private async pendingLogout(saved: SavedSession | null) {
    if (saved?.revoke) { await this.api.logout(saved.refreshToken); await this.storage.write(null); }
  }
  restore = () => this.serial(async () => {
    this.publish({ status: 'loading', user: null });
    this.tokens = null;
    try {
      const saved = await this.storage.read();
      if (!saved || saved.revoke) {
        if (saved) {
          try { await this.pendingLogout(saved); }
          catch { this.publish({ status: 'guest', user: null, message: 'Вы вышли. Отзыв сессии на сервере ожидает подключения.' }); return; }
        }
        this.publish({ status: 'guest', user: null }); return;
      }
      await this.accept(await this.api.refresh(saved.refreshToken));
    } catch (error) {
      if (denied(error)) {
        try { await this.storage.write(null); } catch { /* Fail closed; retry storage on next restore. */ }
        this.publish({ status: 'guest', user: null, message: 'Сессия завершена. Войдите снова.' });
      } else this.publish({ status: 'unavailable', user: null, message: authMessage(error) });
    }
  });
  signIn = (login: string, password: string, register: boolean) => this.serial(async () => {
    if (this.tokens) throw new Error('Already signed in');
    const saved = await this.storage.read();
    if (saved && !saved.revoke) throw new Error('Restore or log out of the previous session first');
    await this.pendingLogout(saved);
    await this.accept(await this.api.signIn(login.trim().toLowerCase(), password, register));
  });
  authorized = <T>(work: (accessToken: string) => Promise<T>): Promise<T> => {
    const expectedSession = this.state.user?.sessionId;
    return this.serial(async () => {
      if (!this.tokens || this.tokens.user.sessionId !== expectedSession) throw new ApiError(401, 'AUTH_REQUIRED');
      try {
        if (Date.parse(this.tokens.accessExpiresAt) <= Date.now() + 30_000) await this.accept(await this.api.refresh(this.tokens.refreshToken));
        try { return await work(this.tokens!.accessToken); }
        catch (error) {
          if (!denied(error)) throw error;
          await this.accept(await this.api.refresh(this.tokens!.refreshToken));
          return await work(this.tokens!.accessToken);
        }
      } catch (error) {
        if (denied(error)) {
          this.tokens = null;
          this.publish({ status: 'guest', user: null, message: 'Сессия завершена. Войдите снова.' });
          await this.storage.write(null);
        }
        throw error;
      }
    });
  };
  check = () => this.authorized(async accessToken => {
    const user = await this.api.current(accessToken);
    this.publish({ status: 'authenticated', user });
    return user;
  });
  logout = () => this.serial(async () => {
    const saved = this.tokens ? { refreshToken: this.tokens.refreshToken } : await this.storage.read();
    // Persist intent before networking, so offline logout cannot restore the session on restart.
    if (saved) await this.storage.write({ ...saved, revoke: true });
    this.tokens = null;
    this.publish({ status: 'guest', user: null });
    if (saved) {
      try { await this.api.logout(saved.refreshToken); await this.storage.write(null); }
      catch { this.publish({ status: 'guest', user: null, message: 'Вы вышли. Отзыв сессии на сервере ожидает подключения.' }); }
    }
  });
}
