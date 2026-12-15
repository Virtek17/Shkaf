import { StyleSheet, Text, View } from 'react-native';
import { uiRadius, uiSpacing } from '@/shared/theme/terem-tokens';

type StatusBadgeProps = { label: string; tone: 'available' | 'active' | 'unavailable' };

// Opaque tints keep the label legible on a photo in either theme.
const tones = {
  available: { surface: '#E1F7EC', text: '#126343', dot: '#159760' },
  active: { surface: '#FFF0E8', text: '#9C3500', dot: '#DC4D00' },
  unavailable: { surface: '#EFEFF0', text: '#515257', dot: '#797A80' },
};

export function StatusBadge({ label, tone }: StatusBadgeProps) {
  const colors = tones[tone];
  return (
    <View style={[styles.badge, { backgroundColor: colors.surface }]}>
      <View style={[styles.dot, { backgroundColor: colors.dot }]} />
      <Text style={[styles.label, { color: colors.text }]}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 5, maxWidth: '100%',
    borderRadius: uiRadius.small, paddingHorizontal: uiSpacing.sm, paddingVertical: 3,
  },
  dot: { width: 6, height: 6, borderRadius: 3 },
  label: { fontSize: 11, lineHeight: 14, fontWeight: '700', flexShrink: 1 },
});
