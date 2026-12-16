import '@/global.css';
import { Platform } from 'react-native';
import { uiColors } from './terem-tokens';

// White labels need a deeper orange than the decorative brand marks.
const actionColors = { action: '#D03E00', onAction: uiColors.paper } as const;

export const Colors = {
  light: {
    text: uiColors.ink,
    background: '#F6F6F6',
    surface: '#FFFFFF',
    backgroundElement: '#EEEEEE',
    backgroundSelected: '#DADADA',
    border: '#BDBDBD',
    outline: uiColors.ink,
    textSecondary: '#565656',
    ...actionColors,
    accentText: '#B93600',
    positiveText: '#096B41',
    errorText: '#B3261E',
    shadow: uiColors.ink,
  },
  dark: {
    text: '#FAFAF8',
    background: '#101010',
    surface: '#1C1C1C',
    backgroundElement: '#242424',
    backgroundSelected: '#404040',
    border: '#494949',
    outline: '#868686',
    textSecondary: '#C4C4C4',
    ...actionColors,
    accentText: '#FF804B',
    positiveText: '#6CE9A7',
    errorText: '#FF938A',
    shadow: '#000000',
  },
} as const;

export type ThemeColor = keyof typeof Colors.light & keyof typeof Colors.dark;

export const Fonts = Platform.select({
  ios: {
    /** iOS `UIFontDescriptorSystemDesignDefault` */
    sans: 'system-ui',
    /** iOS `UIFontDescriptorSystemDesignSerif` */
    serif: 'ui-serif',
    /** iOS `UIFontDescriptorSystemDesignRounded` */
    rounded: 'ui-rounded',
    /** iOS `UIFontDescriptorSystemDesignMonospaced` */
    mono: 'ui-monospace',
  },
  default: {
    sans: 'normal',
    serif: 'serif',
    rounded: 'normal',
    mono: 'monospace',
  },
  web: {
    sans: 'var(--font-display)',
    serif: 'var(--font-serif)',
    rounded: 'var(--font-rounded)',
    mono: 'var(--font-mono)',
  },
});

export const Spacing = {
  half: 2,
  one: 4,
  two: 8,
  three: 16,
  four: 24,
  five: 32,
  six: 64,
} as const;

export const BottomTabInset = Platform.select({ ios: 50, android: 80 }) ?? 0;
export const MaxContentWidth = 800;
