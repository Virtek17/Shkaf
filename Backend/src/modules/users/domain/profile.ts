import { InvalidInputError } from '../../../common/errors/invalid-input.js';
export interface Profile {
  id: string;
  displayName: string;
  email: string | null;
  preferences: { rentalReminders: boolean };
}
export interface ProfilePatch { displayName?: string; email?: string | null; rentalReminders?: boolean; }
export interface ProfileStore { own(accessToken: string, patch?: ProfilePatch): Promise<Profile>; }
const controls = /[\p{Cc}\p{Cf}]/u;
export function validateProfilePatch(value: unknown, preferences: boolean): ProfilePatch {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new InvalidInputError();
  const data = value as Record<string, unknown>;
  const keys = Object.keys(data);
  const allowed = preferences ? ['rentalReminders'] : ['displayName', 'email'];
  if (!keys.length || keys.some(key => !allowed.includes(key))) throw new InvalidInputError();
  const patch: ProfilePatch = {};
  if ('displayName' in data) {
    if (typeof data.displayName !== 'string' || controls.test(data.displayName)) throw new InvalidInputError();
    const name = data.displayName.trim();
    if (![...name].length || [...name].length > 50) throw new InvalidInputError();
    patch.displayName = name;
  }
  if ('email' in data) {
    if (data.email !== null && typeof data.email !== 'string') throw new InvalidInputError();
    const email = typeof data.email === 'string' ? data.email.trim() : '';
    if (typeof data.email === 'string' && controls.test(data.email)) throw new InvalidInputError();
    if (email && (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/u.test(email))) throw new InvalidInputError();
    patch.email = email || null;
  }
  if ('rentalReminders' in data) {
    if (typeof data.rentalReminders !== 'boolean') throw new InvalidInputError();
    patch.rentalReminders = data.rentalReminders;
  }
  return patch;
}
