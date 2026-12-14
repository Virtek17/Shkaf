import { useEffect, useSyncExternalStore, type ReactNode } from 'react';
import { UserContext } from './user-context';
import type { ProfileController, ProfileState } from './profile-controller';
export function UserProvider({ children, controller, owner }: { children: ReactNode; controller: ProfileController; owner: string | null }) {
 const state = useSyncExternalStore(controller.subscribe, controller.getSnapshot, controller.getSnapshot);
 useEffect(() => { controller.bind(owner); }, [controller, owner]);
 // Hide previous account data immediately, before the effect resets the store.
 const visible: ProfileState = state.owner === owner ? state : { owner, status: owner ? 'loading' : 'guest', profile: null, saving: false };
 return <UserContext.Provider value={{ ...visible, controller }}>{children}</UserContext.Provider>;
}
