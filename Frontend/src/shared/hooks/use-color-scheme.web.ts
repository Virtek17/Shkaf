import { useContext } from 'react';
import { ThemePreferenceContext } from '../theme/theme-preference-context';
import { useSystemColorScheme } from './use-system-color-scheme';
export function useColorScheme() {
 const preference = useContext(ThemePreferenceContext)?.preference ?? 'system';
 const system = useSystemColorScheme();
 return preference === 'system' ? system ?? 'light' : preference;
}
