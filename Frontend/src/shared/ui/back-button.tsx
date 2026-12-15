import { StyleSheet } from 'react-native';
import { uiSizes, uiSpacing } from '@/shared/theme/terem-tokens';
import { useTheme } from '@/shared/theme/use-theme';
import { DirectionIcon } from './direction-icon';
import { MotionPressable } from './motion-pressable';
import { TeremText } from './terem-text';

export function BackButton({ label, onPress }: { label: string; onPress: () => void }) {
  const theme = useTheme();
  return (
    <MotionPressable accessibilityRole="button" accessibilityLabel={`Назад, ${label}`} onPress={onPress} style={styles.button}>
      <DirectionIcon direction="back" color={theme.text} />
      <TeremText variant="label" style={styles.label}>{label}</TeremText>
    </MotionPressable>
  );
}

const styles = StyleSheet.create({
  button: { minHeight: uiSizes.touch, alignSelf: 'flex-start', alignItems: 'center', flexDirection: 'row', gap: uiSpacing.sm },
  label: { fontSize: 16, lineHeight: 21 },
});
