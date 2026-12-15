import { useLocalSearchParams, useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import { SectionList, StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated, { FadeIn, useReducedMotion } from 'react-native-reanimated';
import { usePickupPoint } from '@/entities/pickup-point';
import { useCatalog, type CatalogItem } from '@/entities/product';
import { useDebouncedValue } from '@/shared/hooks/use-debounced-value';
import { uiMotion, uiSpacing } from '@/shared/theme/terem-tokens';
import { FailureState } from '@/shared/ui/failure-state';
import { TeremButton } from '@/shared/ui/terem-button';
import { TeremText } from '@/shared/ui/terem-text';
import { CatalogBanner } from '../components/catalog-banner';
import { CatalogFilters } from '../components/catalog-filters';
import { CatalogLoading } from '../components/catalog-loading';
import { ProductCard } from '../components/product-card';
import { filterAvailability, productRows, type CatalogCategory } from '../model/catalog-filter';

function RowGap() {
  return <View style={styles.gap} />;
}

export function CatalogScreen() {
  const reduced = useReducedMotion();
  const { width, fontScale } = useWindowDimensions();
  const compact = width / fontScale < 360;
  const params = useLocalSearchParams<{ point?: string | string[] }>();
  const pointId = typeof params.point === 'string' ? params.point : undefined;
  const point = usePickupPoint(pointId);
  const router = useRouter();
  const [category, setCategory] = useState<CatalogCategory>('all');
  const [query, setQuery] = useState('');
  const [onlyAvailable, setOnlyAvailable] = useState(false);
  const settledQuery = useDebouncedValue(query.trim());
  const catalog = useCatalog({
    q: settledQuery,
    category: category === 'all' ? undefined : category,
    pickupPointId: pointId,
  });
  const loading = catalog.loading || settledQuery !== query.trim();
  const products = useMemo(() => filterAvailability(loading ? [] : catalog.data ?? [], onlyAvailable),
    [loading, catalog.data, onlyAvailable]);
  const sections = useMemo(() => [{ key: 'catalog', data: productRows(products) }], [products]);
  const reload = () => { catalog.reload(); if (pointId) point.reload(); };
  const clearPoint = () => router.setParams({ point: undefined });
  const filtered = Boolean(query.trim() || category !== 'all' || onlyAvailable);

  if (pointId && !point.data) {
    if (point.loading) return <CatalogLoading />;
    return <FailureState
      title={point.error ? 'Не удалось загрузить пункт' : 'Пункт не найден'}
      message={point.error ? 'Проверьте соединение и повторите попытку.' : undefined}
      onRetry={point.error ? point.reload : clearPoint} />;
  }

  return (
    <SectionList<CatalogItem[]>
      initialNumToRender={4}
      maxToRenderPerBatch={4}
      style={styles.screen}
      sections={sections}
      refreshing={catalog.refreshing}
      onRefresh={reload}
      stickySectionHeadersEnabled
      showsVerticalScrollIndicator={false}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag"
      keyExtractor={row => row.map(product => product.id).join(':')}
      contentContainerStyle={styles.listContent}
      ItemSeparatorComponent={RowGap}
      ListHeaderComponent={
        <CatalogBanner point={point.data} onSelect={() => router.navigate('/points')} onClear={clearPoint} />
      }
      renderSectionHeader={() => (
        <CatalogFilters
          compact={compact}
          query={query}
          onQueryChange={setQuery}
          category={category}
          onCategoryChange={setCategory}
          onlyAvailable={onlyAvailable}
          onToggle={() => setOnlyAvailable(previous => !previous)}
          count={loading || catalog.error ? undefined : products.length}
          loading={loading}
          onRefresh={reload}
        />
      )}
      renderSectionFooter={() => {
        if (loading) return <CatalogLoading />;
        if (catalog.error) {
          return <FailureState title="Каталог недоступен" message="Проверьте соединение и повторите попытку." onRetry={reload} />;
        }
        if (products.length) return null;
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
      }}
      renderItem={({ item, index }) => (
        <Animated.View style={styles.cardRow}
          entering={reduced || index > 2 ? undefined : FadeIn.duration(uiMotion.enter).delay(index * 35)}>
          {item.map(product => <ProductCard key={product.id} product={product} compact={compact} />)}
          {item.length === 1 ? <View style={styles.placeholder} /> : null}
        </Animated.View>
      )}
    />
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  listContent: { paddingBottom: uiSpacing.xl },
  cardRow: { flexDirection: 'row', gap: uiSpacing.md, alignItems: 'stretch' },
  gap: { height: uiSpacing.md },
  placeholder: { flex: 1 },
  empty: { paddingVertical: uiSpacing.xl, gap: uiSpacing.md },
});
