import '@/global.css';
import { Platform } from 'react-native';
import { uiColors } from './terem-tokens';

export const Colors = {
  light: {
    text: '#151515',
    background: '#F7F7F5',
    surface: '#FFFFFF',
    backgroundElement: '#EDEDEB',
    backgroundSelected: '#DFDFDC',
    border: '#DDDDDA',
    textSecondary: '#61615F',
    action: uiColors.orange,
    accentText: '#B93600',
    positiveText: '#096B41',
    errorText: '#B3261E',
    shadow: 'rgba(25, 24, 21, 0.09)',
  },
  dark: {
    text: '#FAFAF8',
    background: '#101112',
    surface: '#1C1D1F',
    backgroundElement: '#252628',
    backgroundSelected: '#383A3C',
    border: '#363739',
    textSecondary: '#B5B6B8',
    action: '#D03E00',
    accentText: '#FF804B',
    positiveText: '#6CE9A7',
    errorText: '#FF938A',
    shadow: 'rgba(0, 0, 0, 0.32)',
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
