import { StyleSheet, useWindowDimensions, View } from 'react-native';
import type { PickupPoint } from '@/entities/pickup-point';
import { useTheme } from '@/shared/theme/use-theme';
import { uiSizes, uiSpacing } from '@/shared/theme/terem-tokens';
import { BeriLogo } from '@/shared/ui/beri-logo';
import { DirectionIcon } from '@/shared/ui/direction-icon';
import { LocationPin } from '@/shared/ui/location-pin';
import { MotionPressable } from '@/shared/ui/motion-pressable';
import { TeremText } from '@/shared/ui/terem-text';

type Props = {
  point?: PickupPoint;
  onSelect: () => void;
  onClear: () => void;
};

export function CatalogBanner({ point, onSelect, onClear }: Props) {
  const theme = useTheme();
  const { width, fontScale } = useWindowDimensions();
  const compact = width < 360 || fontScale > 1.15;
  return (
    <View style={styles.banner}>
      <View style={[styles.row, point && compact && styles.stack]}>
        <BeriLogo width={compact ? 120 : point ? 128 : 152} color={theme.text} />
        <View style={styles.location}>
          <MotionPressable accessibilityRole="button"
            accessibilityLabel={point ? `Сменить пункт, ${point.name}, ${point.address}` : 'Все пункты, выбрать пункт выдачи'}
            onPress={onSelect} style={styles.select}>
            <LocationPin />
            <View style={styles.copy}>
              <TeremText variant="label" style={styles.point} numberOfLines={2}>{point?.name ?? 'Все пункты'}</TeremText>
              {point ? <TeremText variant="caption" numberOfLines={1} style={{ color: theme.textSecondary }}>
                {point.address}
              </TeremText> : null}
            </View>
            <DirectionIcon direction="next" size={16} color={theme.text} />
          </MotionPressable>
          {point ? (
            <MotionPressable accessibilityRole="button" accessibilityLabel="Показать все пункты"
              onPress={onClear} style={styles.clear}>
              <DirectionIcon direction="close" color={theme.text} size={19} />
            </MotionPressable>
          ) : null}
        </View>
      </View>
      {point?.status === 'unavailable' ? (
        <TeremText variant="label" style={{ color: theme.accentText }}>
          {point.unavailableReason ?? 'Пункт на обслуживании.'}
        </TeremText>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  banner: { gap: uiSpacing.sm, paddingBottom: uiSpacing.md },
  point: { fontWeight: '800', fontSize: 13, textTransform: 'uppercase' },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: uiSpacing.md },
  stack: { flexDirection: 'column', alignItems: 'stretch' },
  location: { flexDirection: 'row', alignItems: 'center', flexShrink: 1 },
  select: { flexDirection: 'row', alignItems: 'center', flexShrink: 1, gap: 6, minHeight: uiSizes.touch },
  copy: { gap: 2, flexShrink: 1 },
  clear: { width: uiSizes.touch, height: uiSizes.touch, justifyContent: 'center', alignItems: 'center' },
});
