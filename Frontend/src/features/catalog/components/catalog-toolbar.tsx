import { useState } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated, { FadeIn, useAnimatedStyle, useReducedMotion, withTiming } from 'react-native-reanimated';
import { uiColors, uiMotion, uiSizes, uiSpacing } from '@/shared/theme/terem-tokens';
import { useTheme } from '@/shared/theme/use-theme';
import { DirectionIcon } from '@/shared/ui/direction-icon';
import { MotionPressable } from '@/shared/ui/motion-pressable';
import { SearchIcon } from '@/shared/ui/search-field';
import { TeremText } from '@/shared/ui/terem-text';
import { catalogCategories } from '../model/catalog-filter';
import { CatalogCategories, CatalogSearch, type CatalogFilterProps } from './catalog-filters';

type SummaryProps = {
  count?: number;
  onlyAvailable: boolean;
  onToggle: () => void;
};

function AvailabilityToggle({ checked, onPress, mode = 'full' }: {
  checked: boolean; onPress: () => void; mode?: 'full' | 'short' | 'narrow';
}) {
  const theme = useTheme();
  const short = mode !== 'full';
  const thumbStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: withTiming(checked ? 16 : 0, { duration: uiMotion.settle }) }],
  }));
  return (
    <MotionPressable accessibilityRole="switch" accessibilityLabel="Только доступные"
      accessibilityState={{ checked }} aria-checked={checked} onPress={onPress}
      style={[styles.toggle, short && styles.shortToggle, mode === 'narrow' && styles.narrowToggle]}>
      <TeremText variant="caption" style={[styles.toggleLabel, mode === 'short' && styles.shortLabel]}
        adjustsFontSizeToFit numberOfLines={short ? 1 : undefined}>
        {short ? 'Доступные' : 'Только доступные'}
      </TeremText>
      <View style={[styles.track, {
        backgroundColor: checked ? uiColors.orange : theme.surface,
        borderColor: checked ? uiColors.orange : theme.outline,
      }]}>
        <Animated.View style={[styles.thumb, { backgroundColor: checked ? uiColors.ink : theme.text }, thumbStyle]} />
      </View>
    </MotionPressable>
  );
}

export function CatalogToolbar({ filters, count, onlyAvailable, onToggle }: SummaryProps & { filters: CatalogFilterProps }) {
  const theme = useTheme();
  const reduced = useReducedMotion();
  const { width, fontScale } = useWindowDimensions();
  const narrow = width / fontScale < 340;
  const [panel, setPanel] = useState<'search' | 'categories' | null>(null);
  const categoriesOpen = panel === 'categories';
  const label = catalogCategories.find(option => option.value === filters.category)!.label;
  const title = count === undefined ? label : `${label} [${count}]`;
  const query = filters.query.trim();
  const close = () => setPanel(null);
  const enter = reduced ? undefined : FadeIn.duration(uiMotion.settle);

  if (panel === 'search') {
    return (
      <Animated.View entering={enter} style={[styles.pinned, styles.search, { backgroundColor: theme.background }]}>
        <MotionPressable accessibilityRole="button" accessibilityLabel="Свернуть поиск"
          style={styles.iconButton} onPress={close}>
          <DirectionIcon direction="back" color={theme.text} />
        </MotionPressable>
        <View style={styles.field}>
          <CatalogSearch {...filters} autoFocus onSubmit={close} />
        </View>
      </Animated.View>
    );
  }

  return (
    <Animated.View entering={enter} style={[styles.pinned, styles.panels, { backgroundColor: theme.background }]}>
      <View style={[styles.bar, { backgroundColor: theme.surface, borderColor: theme.outline }]}>
        <MotionPressable accessibilityRole="button" accessibilityLabel={query ? `Поиск, ${query}` : 'Поиск'}
          onPress={() => setPanel('search')} style={styles.iconButton}>
          <SearchIcon color={query ? theme.accentText : theme.text} />
        </MotionPressable>
        <MotionPressable accessibilityRole="button" accessibilityLabel={`Категория, ${title}`}
          accessibilityState={{ expanded: categoriesOpen }} accessibilityLiveRegion="polite"
          onPress={() => setPanel(categoriesOpen ? null : 'categories')}
          style={[styles.category, { backgroundColor: theme.action, borderColor: theme.outline }]}>
          <TeremText variant="label" numberOfLines={1} adjustsFontSizeToFit
            style={[styles.categoryLabel, filters.compact && styles.smallLabel, narrow && styles.narrowLabel, { color: theme.onAction }]}>
            {title}
          </TeremText>
          <View style={categoriesOpen ? styles.up : styles.down}>
            <DirectionIcon direction="next" size={16} color={theme.onAction} />
          </View>
        </MotionPressable>
        <AvailabilityToggle checked={onlyAvailable} onPress={onToggle} mode={narrow ? 'narrow' : 'short'} />
      </View>
      {categoriesOpen ? (
        <Animated.View entering={enter}>
          <CatalogCategories {...filters} onCategoryChange={next => { close(); filters.onCategoryChange(next); }} />
        </Animated.View>
      ) : null}
    </Animated.View>
  );
}

export function CatalogHeading({ compact, count, onlyAvailable, onToggle }: SummaryProps & { compact: boolean }) {
  const theme = useTheme();
  return (
    <View style={[styles.heading, { backgroundColor: theme.background }]}>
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
  );
}

const styles = StyleSheet.create({
  pinned: { position: 'absolute', top: 0, left: 0, right: 0, zIndex: 1, paddingBottom: uiSpacing.sm },
  heading: {
    minHeight: uiSizes.input, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center',
    justifyContent: 'space-between', columnGap: uiSpacing.xs,
  },
  count: { flexDirection: 'row', alignItems: 'center', gap: uiSpacing.sm },
  title: { fontSize: 18, lineHeight: 24, textTransform: 'uppercase' },
  compactTitle: { fontSize: 15 },
  total: { fontSize: 15, fontWeight: '800', fontVariant: ['tabular-nums'] },
  panels: { gap: uiSpacing.sm },
  bar: { minHeight: uiSizes.input, flexDirection: 'row', borderWidth: uiSizes.border },
  search: { flexDirection: 'row', alignItems: 'center' },
  field: { flex: 1, minWidth: 0 },
  iconButton: { width: uiSizes.touch, minHeight: uiSizes.touch, alignItems: 'center', justifyContent: 'center' },
  category: {
    flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
    paddingHorizontal: uiSpacing.xs, gap: uiSpacing.xs, borderLeftWidth: uiSizes.border, borderRightWidth: uiSizes.border,
  },
  categoryLabel: { fontSize: 15, textTransform: 'uppercase', fontWeight: '800', fontVariant: ['tabular-nums'], flexShrink: 1 },
  smallLabel: { fontSize: 14 },
  narrowLabel: { fontSize: 13 },
  down: { transform: [{ rotate: '90deg' }] },
  up: { transform: [{ rotate: '-90deg' }] },
  toggle: { marginLeft: 'auto', minHeight: uiSizes.touch, flexDirection: 'row', alignItems: 'center', gap: uiSpacing.sm },
  shortToggle: { maxWidth: '42%', paddingHorizontal: uiSpacing.sm, gap: 6 },
  narrowToggle: { paddingHorizontal: uiSpacing.xs, gap: uiSpacing.xs },
  toggleLabel: { fontWeight: '600', flexShrink: 1 },
  shortLabel: { fontSize: 13, fontWeight: '500' },
  track: { width: 38, height: 22, borderWidth: 1, padding: 2 },
  thumb: { height: 16, width: 16 },
});
