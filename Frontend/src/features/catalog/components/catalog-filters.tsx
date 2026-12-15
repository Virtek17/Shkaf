import { Keyboard, StyleSheet, View } from 'react-native';
import Animated, { useAnimatedStyle, withTiming } from 'react-native-reanimated';
import Svg, { Circle, Path } from 'react-native-svg';
import { uiColors, uiMotion, uiSizes, uiSpacing } from '@/shared/theme/terem-tokens';
import { useTheme } from '@/shared/theme/use-theme';
import { MotionPressable } from '@/shared/ui/motion-pressable';
import { SearchField } from '@/shared/ui/search-field';
import { TeremChoiceGroup } from '@/shared/ui/terem-choice-group';
import { TeremText } from '@/shared/ui/terem-text';
import { catalogCategories, type CatalogCategory } from '../model/catalog-filter';

type Props = {
  compact: boolean;
  query: string;
  onQueryChange: (value: string) => void;
  category: CatalogCategory;
  onCategoryChange: (value: CatalogCategory) => void;
  onlyAvailable: boolean;
  onToggle: () => void;
  count?: number;
  loading: boolean;
  onRefresh: () => void;
};

function categoryIcon(category: CatalogCategory, color: string) {
  return (
    <Svg aria-hidden={true} width={18} height={18} viewBox="0 0 24 24" fill="none"
      stroke={color} strokeWidth={2} strokeLinejoin="miter" strokeLinecap="square">
      {category === 'all' ? (
        <Path d="M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z" />
      ) : category === 'technology' ? (
        <Path d="M14 2 4 14h7l-1 8L20 10h-7Z" />
      ) : (
        <>
          <Circle cx={12} cy={12} r={4} />
          <Path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5" />
        </>
      )}
    </Svg>
  );
}

function AvailabilityToggle({ checked, onPress }: { checked: boolean; onPress: () => void }) {
  const theme = useTheme();
  const thumbStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: withTiming(checked ? 16 : 0, { duration: uiMotion.settle }) }],
  }));
  return (
    <MotionPressable accessibilityRole="switch" accessibilityLabel="Только доступные"
      accessibilityState={{ checked }} aria-checked={checked} onPress={onPress} style={styles.toggle}>
      <TeremText variant="caption" style={styles.toggleLabel}>Только доступные</TeremText>
      <View style={[styles.track, { backgroundColor: checked ? uiColors.orange : theme.surface, borderColor: checked ? uiColors.orange : theme.outline }]}>
        <Animated.View style={[styles.thumb, { backgroundColor: checked ? uiColors.ink : theme.text }, thumbStyle]} />
      </View>
    </MotionPressable>
  );
}

export function CatalogFilters({
  compact, query, onQueryChange, category, onCategoryChange, onlyAvailable, onToggle, count, loading, onRefresh,
}: Props) {
  const theme = useTheme();
  return (
    <View style={[styles.filters, { backgroundColor: theme.background }]}>
      <SearchField value={query} onChangeText={onQueryChange} placeholder="Найти вещь" loading={loading} onRefresh={onRefresh} />
      <TeremChoiceGroup
        accessibilityLabel="Категория"
        options={catalogCategories}
        value={category}
        renderIcon={compact ? undefined : categoryIcon}
        onChange={next => { Keyboard.dismiss(); onCategoryChange(next); }}
      />
      <View style={styles.toolbar}>
        <View style={styles.count}>
          <TeremText accessibilityRole="header" variant="cardTitle" style={[styles.title, compact && styles.compactTitle]}>
            Каталог
          </TeremText>
          {count !== undefined ? (
            <TeremText variant="label" accessibilityLiveRegion="polite" style={[styles.total, { color: theme.accentText }]}>
              [{count}]
            </TeremText>
          ) : null}
        </View>
        <AvailabilityToggle checked={onlyAvailable} onPress={onToggle} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  filters: { gap: uiSpacing.sm },
  toolbar: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', columnGap: uiSpacing.xs },
  count: { flexDirection: 'row', alignItems: 'center', gap: uiSpacing.sm },
  title: { fontSize: 18, lineHeight: 24, textTransform: 'uppercase' },
  compactTitle: { fontSize: 15 },
  total: { fontSize: 15, fontWeight: '800', fontVariant: ['tabular-nums'] },
  toggle: { marginLeft: 'auto', minHeight: uiSizes.touch, flexDirection: 'row', alignItems: 'center', gap: uiSpacing.sm },
  toggleLabel: { fontWeight: '600', flexShrink: 1 },
  track: { width: 38, height: 22, borderWidth: 1, padding: 2 },
  thumb: { height: 16, width: 16 },
});
