import { useState, type ReactNode } from 'react';
import { ThemePreferenceContext, type ThemePreference } from './theme-preference-context';
export function ThemePreferenceProvider({ children }: { children: ReactNode }) {
 const [preference, setPreference] = useState<ThemePreference>('system');
 return <ThemePreferenceContext.Provider value={{ preference, setPreference }}>{children}</ThemePreferenceContext.Provider>;
}
