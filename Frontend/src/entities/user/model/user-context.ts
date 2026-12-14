import { createContext, useContext } from 'react';
import type { ProfileController, ProfileState } from './profile-controller';
export const UserContext = createContext<(ProfileState & { controller: ProfileController }) | null>(null);
export function useUser() {
 const context = useContext(UserContext);
 if (!context) throw new Error('UserProvider is required');
 return context;
}
