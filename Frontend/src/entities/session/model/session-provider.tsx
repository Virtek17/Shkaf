import { createContext, useContext, useEffect, useSyncExternalStore, type ReactNode } from 'react';
import { AppState } from 'react-native';
import type { SessionController } from './session-controller';
const SessionContext = createContext<SessionController | null>(null);
export function SessionProvider({ controller, children }: { controller: SessionController; children: ReactNode }) {
  useEffect(() => {
    void controller.restore();
    const listener = AppState.addEventListener('change', state => {
      if (state === 'active' && controller.getSnapshot().status === 'authenticated') void controller.check().catch(() => undefined);
    });
    return () => listener.remove();
  }, [controller]);
  return <SessionContext.Provider value={controller}>{children}</SessionContext.Provider>;
}
export function useSession() {
  const controller = useContext(SessionContext);
  if (!controller) throw new Error('SessionProvider is required');
  const state = useSyncExternalStore(controller.subscribe, controller.getSnapshot, controller.getSnapshot);
  return { ...state, controller };
}
