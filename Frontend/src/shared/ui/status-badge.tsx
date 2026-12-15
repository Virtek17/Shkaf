import { StyleSheet, Text, View } from 'react-native';
import { uiColors, uiSpacing } from '@/shared/theme/terem-tokens';

type StatusBadgeProps = { label: string; tone: 'available' | 'active' | 'unavailable' };

const signal = { available: '#44EA8B', active: uiColors.orange, unavailable: '#B9B9B9' };

export function StatusBadge({ label, tone }: StatusBadgeProps) {
  return (
    <View style={styles.badge}>
      <View style={[styles.signal, { backgroundColor: signal[tone] }]} />
      <Text style={styles.label}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 6, maxWidth: '100%',
    paddingHorizontal: uiSpacing.sm, paddingVertical: uiSpacing.xs, backgroundColor: uiColors.ink,
  },
  signal: { width: 7, height: 7 },
  label: {
    fontSize: 10, lineHeight: 14, fontWeight: '800', letterSpacing: 0.3,
    textTransform: 'uppercase', color: uiColors.paper, flexShrink: 1,
  },
});
