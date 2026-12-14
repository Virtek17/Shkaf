import { createContext, useContext } from 'react';
export type ThemePreference = 'light' | 'dark' | 'system';
export const ThemePreferenceContext = createContext<{ preference: ThemePreference; setPreference: (value: ThemePreference) => void } | null>(null);
export function useThemePreference() {
 const context = useContext(ThemePreferenceContext);
 if (!context) throw new Error('ThemePreferenceProvider is required');
 return context;
}
