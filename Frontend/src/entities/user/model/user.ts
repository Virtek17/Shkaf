export type UserProfile = { name: string; email: string };
export type AccountProfile = UserProfile & { id: string; reminders: boolean };
export interface ProfileRepository {
 load(): Promise<AccountProfile>;
 save(value: UserProfile): Promise<AccountProfile>;
 saveReminders(enabled: boolean): Promise<AccountProfile>;
}
export function validateProfile(profile: UserProfile): string | null {
 if (!profile.name.trim() || [...profile.name.trim()].length > 50 || /[\p{Cc}\p{Cf}]/u.test(profile.name)) return 'Введите имя от 1 до 50 символов без управляющих символов.';
 if (/[\p{Cc}\p{Cf}]/u.test(profile.email) || profile.email.trim().length > 254 || (profile.email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(profile.email.trim()))) return 'Проверьте адрес электронной почты.';
 return null;
}
