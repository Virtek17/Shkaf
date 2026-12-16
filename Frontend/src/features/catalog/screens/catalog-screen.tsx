import { useLocalSearchParams, useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import { FlatList, Platform, StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated, { FadeIn, useReducedMotion } from 'react-native-reanimated';
import { usePickupPoint } from '@/entities/pickup-point';
import { useCatalog, type CatalogItem } from '@/entities/product';
import { useDebouncedValue } from '@/shared/hooks/use-debounced-value';
import { uiMotion, uiSizes, uiSpacing } from '@/shared/theme/terem-tokens';
import { MaxContentWidth } from '@/shared/theme/theme';
import { FailureState } from '@/shared/ui/failure-state';
import { TeremButton } from '@/shared/ui/terem-button';
import { TeremText } from '@/shared/ui/terem-text';
import { CatalogBanner } from '../components/catalog-banner';
import { CatalogFilters } from '../components/catalog-filters';
import { CatalogLoading } from '../components/catalog-loading';
import { CatalogHeading, CatalogToolbar } from '../components/catalog-toolbar';
import { ProductCard } from '../components/product-card';
import { useCatalogHeader } from '../hooks/use-catalog-header';
import { categoryFilters, filterCatalogItems, productRows, type CatalogCategory } from '../model/catalog-filter';

function RowGap() {
  return <View style={styles.gap} />;
}

export function CatalogScreen() {
  const reduced = useReducedMotion();
  const { width, fontScale } = useWindowDimensions();
  const scaledWidth = Math.min(width, MaxContentWidth) / fontScale;
  const compact = scaledWidth < 360;
  const categoryColumns = scaledWidth >= 700 ? 6 : scaledWidth < 280 ? 2 : 3;
  const params = useLocalSearchParams<{ point?: string | string[] }>();
  const pointId = typeof params.point === 'string' ? params.point : undefined;
  const point = usePickupPoint(pointId);
  const router = useRouter();
  const [category, setCategory] = useState<CatalogCategory>('all');
  const [query, setQuery] = useState('');
  const [onlyAvailable, setOnlyAvailable] = useState(false);
  const { list: listRef, collapsed, onLayout, onScroll, onHeaderLayout, minHeight, showFirstRow } = useCatalogHeader();
  const settledQuery = useDebouncedValue(query.trim());
  const catalog = useCatalog({
    q: settledQuery,
    category: categoryFilters[category].serverCategory,
    pickupPointId: pointId,
  });
  const loading = catalog.loading || settledQuery !== query.trim();
  const products = useMemo(() => filterCatalogItems(loading ? [] : catalog.data ?? [], category, onlyAvailable),
    [loading, catalog.data, category, onlyAvailable]);
  const rows = useMemo(() => productRows(products), [products]);
  const reload = () => { catalog.reload(); if (pointId) point.reload(); };
  const clearPoint = () => router.setParams({ point: undefined });
  const filtered = Boolean(query.trim() || category !== 'all' || onlyAvailable);
  const summary = {
    count: loading || catalog.error ? undefined : products.length,
    onlyAvailable,
    onToggle: () => { showFirstRow(); setOnlyAvailable(previous => !previous); },
  };
  const filters = {
    compact, categoryColumns, query, category, loading, onRefresh: reload,
    onQueryChange: (value: string) => {
      if (value.trim() !== query.trim()) showFirstRow();
      setQuery(value);
    },
    onCategoryChange: (value: CatalogCategory) => {
      if (value !== category) showFirstRow();
      setCategory(value);
    },
  };

  if (pointId && !point.data) {
    if (point.loading) return <CatalogLoading />;
    return <FailureState
      title={point.error ? 'Не удалось загрузить пункт' : 'Пункт не найден'}
      message={point.error ? 'Проверьте соединение и повторите попытку.' : undefined}
      onRetry={point.error ? point.reload : clearPoint} />;
  }

  function renderEmpty() {
    if (loading) return <CatalogLoading />;
    if (catalog.error) {
      return <FailureState title="Каталог недоступен" message="Проверьте соединение и повторите попытку." onRetry={reload} />;
    }
    return (
      <View style={styles.empty} accessibilityLiveRegion="polite">
        <TeremText variant="label">{filtered ? 'Ничего не найдено' : 'Пока нет вещей'}</TeremText>
        <TeremText>
          {filtered ? 'Попробуйте изменить запрос или сбросить фильтры.' : 'Загляните сюда позже или посмотрите другие пункты.'}
        </TeremText>
        {filtered ? (
          <TeremButton label="Сбросить фильтры" variant="secondary"
            onPress={() => { setCategory('all'); setQuery(''); setOnlyAvailable(false); }} />
        ) : (
          <TeremButton label="К пунктам выдачи" variant="secondary" onPress={() => router.navigate('/points')} />
        )}
      </View>
    );
  }

  return (
    <View style={styles.screen}>
      <FlatList<CatalogItem[]>
        ref={listRef}
        onLayout={onLayout}
        onScroll={onScroll}
        scrollEventThrottle={16}
        initialNumToRender={4}
        maxToRenderPerBatch={4}
        style={styles.screen}
        data={rows}
        refreshing={catalog.refreshing}
        onRefresh={reload}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode={Platform.OS === 'web' && collapsed ? 'none' : 'on-drag'}
        keyExtractor={row => row.map(product => product.id).join(':')}
        contentContainerStyle={[styles.listContent, { minHeight }]}
        ItemSeparatorComponent={RowGap}
        ListHeaderComponent={
          <View pointerEvents={collapsed ? 'none' : 'auto'} aria-hidden={collapsed}>
            <View onLayout={onHeaderLayout}>
              <CatalogBanner point={point.data} onSelect={() => router.navigate('/points')} onClear={clearPoint} />
              <CatalogFilters {...filters} />
            </View>
            <View style={styles.headingSlot}>
              {!collapsed && <CatalogHeading compact={compact} {...summary} />}
            </View>
          </View>
        }
        ListEmptyComponent={rows.length ? undefined : renderEmpty()}
        renderItem={({ item, index }) => (
          <Animated.View style={styles.cardRow}
            entering={reduced || index > 2 ? undefined : FadeIn.duration(uiMotion.enter).delay(index * 35)}>
            {item.map(product => <ProductCard key={product.id} product={product} compact={compact} />)}
            {item.length === 1 ? <View style={styles.placeholder} /> : null}
          </Animated.View>
        )}
      />
      {/* Keep touch targets outside the list's animated sticky-header transform. */}
      {collapsed && <CatalogToolbar filters={filters} {...summary} />}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, minHeight: 0 },
  headingSlot: { minHeight: uiSizes.input, marginBottom: uiSpacing.sm },
  listContent: { paddingBottom: uiSpacing.xl },
  cardRow: { flexDirection: 'row', gap: uiSpacing.md, alignItems: 'stretch' },
  gap: { height: uiSpacing.md },
  placeholder: { flex: 1 },
  empty: { paddingVertical: uiSpacing.xl, gap: uiSpacing.md },
});
