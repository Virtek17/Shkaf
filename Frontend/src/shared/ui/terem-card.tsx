import { StyleSheet, View, type ViewProps } from 'react-native';
import { uiRadius, uiSizes } from '@/shared/theme/terem-tokens';
import { useTheme } from '@/shared/theme/use-theme';

export function TeremCard({ style, ...props }: ViewProps) {
  const theme = useTheme();
  return <View style={[styles.card, {
    borderColor: theme.border,
    backgroundColor: theme.surface,
    boxShadow: `0 ${uiSizes.shadow}px 0 ${theme.shadow}`,
  }, style]} {...props} />;
}

const styles = StyleSheet.create({
  card: { borderWidth: uiSizes.border, borderRadius: uiRadius.card, marginBottom: uiSizes.shadow },
});
