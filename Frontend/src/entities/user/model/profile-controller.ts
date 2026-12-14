import { ApiError } from '../../../shared/api/client';
import { validateProfile, type AccountProfile, type ProfileRepository, type UserProfile } from './user';
export interface ProfileState { owner: string | null; status: 'guest' | 'loading' | 'ready' | 'error'; profile: AccountProfile | null; saving: boolean; error?: string; }
export function profileMessage(error: unknown) {
  if (error instanceof ApiError && error.status === 401) return 'Сессия завершена. Войдите снова.';
  if (error instanceof ApiError && error.status === 400) return 'Проверьте введённые данные.';
  return 'Не удалось загрузить или сохранить данные. Проверьте соединение и повторите попытку.';
}
export class ProfileController {
  private state: ProfileState = { owner: null, status: 'guest', profile: null, saving: false };
  private version = 0;
  private listeners = new Set<() => void>();
  constructor(private readonly repository: ProfileRepository) {}
  getSnapshot = () => this.state;
  subscribe = (listener: () => void) => { this.listeners.add(listener); return () => { this.listeners.delete(listener); }; };
  private publish(state: ProfileState) { this.state = state; this.listeners.forEach(listener => listener()); }
  private checkOwner(profile: AccountProfile) {
    if (profile.id !== this.state.owner?.split(':')[0]) throw new Error('Profile owner mismatch');
  }
  bind = (owner: string | null) => {
    if (this.state.owner === owner) return;
    this.version++;
    this.publish({ owner, status: owner ? 'loading' : 'guest', profile: null, saving: false });
    if (owner) void this.reload();
  };
  reload = async () => {
    if (!this.state.owner || this.state.saving) return;
    const version = ++this.version;
    this.publish({ ...this.state, status: 'loading', error: undefined });
    try {
      const profile = await this.repository.load();
      if (version === this.version) { this.checkOwner(profile); this.publish({ ...this.state, profile, status: 'ready' }); }
    } catch (error) {
      if (version === this.version) this.publish({ ...this.state, profile: null, status: 'error', error: profileMessage(error) });
    }
  };
  private async save(work: () => Promise<AccountProfile>) {
    if (!this.state.owner || !this.state.profile || this.state.saving || this.state.status !== 'ready') throw new Error('Profile is not ready');
    const version = ++this.version;
    this.publish({ ...this.state, saving: true, error: undefined });
    try {
      const profile = await work();
      if (version !== this.version) throw new Error('Account changed');
      this.checkOwner(profile);
      this.publish({ ...this.state, profile, saving: false });
    } catch (error) {
      if (version === this.version) this.publish({ ...this.state, saving: false, error: profileMessage(error) });
      throw error;
    }
  }
  saveProfile = (value: UserProfile) => {
    const invalid = validateProfile(value);
    if (invalid) return Promise.reject(new Error(invalid));
    return this.save(() => this.repository.save(value));
  };
  saveReminders = (enabled: boolean) => this.save(() => this.repository.saveReminders(enabled));
}
