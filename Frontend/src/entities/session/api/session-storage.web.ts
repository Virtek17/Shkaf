import type { SavedSession, SessionStorage } from '../model/session';
// Web preview only: no tokens in localStorage/sessionStorage; reload requires login.
let value: SavedSession | null = null;
export const sessionStorage: SessionStorage = {
  async read() { return value; },
  async write(next) { value = next; },
};
