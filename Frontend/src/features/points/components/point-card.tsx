import { StyleSheet, View } from 'react-native';
import { DirectionIcon } from '@/shared/ui/direction-icon';
import { LocationPin } from '@/shared/ui/location-pin';
import type { PickupPoint } from '@/entities/pickup-point';
import { uiColors, uiSpacing } from '@/shared/theme/terem-tokens';
import { useTheme } from '@/shared/theme/use-theme';
import { MotionPressable } from '@/shared/ui/motion-pressable';
import { TeremCard } from '@/shared/ui/terem-card';
import { TeremText } from '@/shared/ui/terem-text';

type PointCardProps = {
  point: PickupPoint;
  onOpen: () => void;
};

function InventoryMeter({ availableCount, totalCount }: PickupPoint['inventory']) {
  const theme = useTheme();
  // Use one segment per item while it remains legible. Large inventories use a single bar.
  if (totalCount > 12) {
    return (
      <View style={[styles.meter, { backgroundColor: theme.backgroundSelected }]}>
        <View style={{ width: `${100 * availableCount / totalCount}%`, backgroundColor: theme.positiveText }} />
      </View>
    );
  }
  return (
    <View style={styles.meter}>
      {Array.from({ length: totalCount }, (_, index) => (
        <View key={index} style={[
          styles.segment,
          { backgroundColor: index < availableCount ? theme.positiveText : theme.backgroundSelected },
        ]} />
      ))}
    </View>
  );
}

export function PointCard({ point, onOpen }: PointCardProps) {
  const theme = useTheme();
  const available = point.status === 'available';
  const { totalCount, availableCount, categories } = point.inventory;
  const categoryNames = categories.map(category => category === 'technology' ? 'Техника' : 'Для отдыха').join(' · ');
  const stock = totalCount ? `Доступно ${availableCount} из ${totalCount}` : 'Каталог пока пуст';
  const status = available ? stock : 'Временно недоступен';
  const caption = available
    ? totalCount ? categoryNames : ''
    : point.unavailableReason || 'Выберите другой пункт.';
  const label = [point.name, point.address, point.hours, status, caption, available && 'Открыть каталог']
    .filter(Boolean).join('. ');

  return (
    <MotionPressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !available }}
      disabled={!available}
      onPress={onOpen}
      depth={2}
    >
      <TeremCard style={styles.card}>
        <View style={styles.heading}>
          <LocationPin size={24} color={available ? uiColors.orange : theme.textSecondary} />
          <TeremText variant="cardTitle" style={styles.title}>{point.name}</TeremText>
        </View>
        <View style={styles.details}>
          <TeremText style={styles.address}>{point.address}</TeremText>
          <TeremText style={[styles.hours, { color: theme.textSecondary }]}>{point.hours}</TeremText>
        </View>
        <View style={[styles.footer, { borderTopColor: theme.border }]}>
          <View style={styles.summary}>
            <TeremText variant="label" style={styles.status}>
              {status}
            </TeremText>
            {available ? (
              <View style={styles.link}>
                <TeremText variant="label" style={{ color: theme.accentText, textTransform: 'uppercase', fontSize: 12 }}>Каталог</TeremText>
                <DirectionIcon direction="open" size={18} color={uiColors.orange} />
              </View>
            ) : null}
          </View>
          {available && totalCount > 0 ? <InventoryMeter {...point.inventory} /> : null}
          {caption ? (
            <TeremText variant="caption" style={[styles.caption, { color: theme.textSecondary }]}>
              {caption}
            </TeremText>
          ) : null}
        </View>
      </TeremCard>
    </MotionPressable>
  );
}

const styles = StyleSheet.create({
  card: { padding: uiSpacing.lg, gap: uiSpacing.md },
  heading: { flexDirection: 'row', alignItems: 'flex-start', gap: uiSpacing.sm },
  title: { flex: 1, fontSize: 17, lineHeight: 24, textTransform: 'uppercase' },
  details: { gap: uiSpacing.xs },
  address: { fontSize: 16, lineHeight: 21, fontWeight: '600' },
  hours: { fontSize: 14, lineHeight: 20 },
  footer: { paddingTop: uiSpacing.md, borderTopWidth: 1, gap: uiSpacing.sm },
  summary: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: uiSpacing.sm },
  status: { fontWeight: '800', fontVariant: ['tabular-nums'] },
  link: { marginLeft: 'auto', flexDirection: 'row', gap: uiSpacing.xs, alignItems: 'center' },
  meter: { flexDirection: 'row', height: 7, gap: uiSpacing.xs, overflow: 'hidden' },
  segment: { flex: 1 },
  caption: { fontSize: 13, lineHeight: 18 },
});
