import { validateProfilePatch, type ProfileStore } from '../domain/profile.js';
export class ProfileService {
  constructor(private readonly store: ProfileStore) {}
  get(accessToken: string) { return this.store.own(accessToken); }
  update(accessToken: string, body: unknown, preferences: boolean) {
    return this.store.own(accessToken, validateProfilePatch(body, preferences));
  }
}
