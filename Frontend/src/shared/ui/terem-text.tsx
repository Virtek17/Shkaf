import { Text, type TextProps } from 'react-native';
import { uiType } from '@/shared/theme/terem-tokens';
import { useTheme } from '@/shared/theme/use-theme';

type TeremTextProps = TextProps & { variant?: keyof typeof uiType; accent?: boolean };

export function TeremText({ variant = 'body', accent = false, style, ...props }: TeremTextProps) {
  const theme = useTheme();
  return <Text style={[{ color: theme.text }, uiType[variant], accent && { color: theme.accentText }, style]} {...props} />;
}
