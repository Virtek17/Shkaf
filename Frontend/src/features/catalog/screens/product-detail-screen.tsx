import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { availabilityMessage, useCatalogProduct, type CatalogProduct, type CatalogTariff } from '@/entities/product';
import { ScreenFrame } from '@/shared/layout/screen-frame';
import { uiColors, uiSpacing } from '@/shared/theme/terem-tokens';
import { useTheme } from '@/shared/theme/use-theme';
import { BackButton } from '@/shared/ui/back-button';
import { FailureState } from '@/shared/ui/failure-state';
import { LocationPin } from '@/shared/ui/location-pin';
import { RefreshButton } from '@/shared/ui/search-field';
import { StatusBadge } from '@/shared/ui/status-badge';
import { TeremButton } from '@/shared/ui/terem-button';
import { TeremText } from '@/shared/ui/terem-text';
import { ProductGallery } from '../components/product-gallery';
import { ProductTariffs } from '../components/product-tariffs';
import { illustrations } from '../model/catalog-illustrations';
import { productImages } from '../model/product-images';

type ProductInfoProps = {
  product: CatalogProduct;
  period: CatalogTariff['periodCode'];
  onPeriodChange: (period: CatalogTariff['periodCode']) => void;
};

function ProductInfo({ product, period, onPeriodChange }: ProductInfoProps) {
  const theme = useTheme();
  const available = product.availability.status === 'available';
  const urls = productImages(product, illustrations);
  const secondary = { color: theme.textSecondary };
  const divider = { borderTopColor: theme.border };

  return (
    <>
      <ProductGallery key={JSON.stringify(product.photoUrls)} urls={urls} name={product.name} />
      <View style={styles.summary}>
        <View style={styles.meta}>
          <StatusBadge label={availabilityMessage(product)} tone={available ? 'available' : 'unavailable'} />
          <TeremText variant="caption" style={secondary}>{product.displayCode}</TeremText>
        </View>
        <TeremText variant="cardTitle" accessibilityRole="header" style={styles.title}>{product.name}</TeremText>
        <View style={styles.location}>
          <LocationPin size={18} />
          <TeremText variant="label" style={styles.locationLabel}>
            {product.pickupPoint.name}
            <TeremText variant="caption" style={secondary}>  ·  {product.pickupPoint.address}</TeremText>
          </TeremText>
        </View>
      </View>
      <ProductTariffs tariffs={product.tariffs} period={period} onChange={onPeriodChange} />
      <View style={styles.summary}>
        <TeremButton label={available ? 'Взять в аренду' : 'Недоступно'} disabled />
        {available ? <TeremText variant="caption" style={[styles.note, secondary]}>
          Оформление аренды скоро станет доступно.
        </TeremText> : null}
      </View>
      <View style={[styles.section, divider]}>
        <TeremText accessibilityRole="header" style={styles.sectionTitle}>О вещи</TeremText>
        <TeremText>{product.description}</TeremText>
        <View style={styles.attribute}>
          <TeremText style={secondary}>Состояние</TeremText>
          <TeremText variant="label" style={styles.value}>{product.condition.label}</TeremText>
        </View>
        {product.condition.details ? <TeremText style={secondary}>{product.condition.details}</TeremText> : null}
      </View>
      <View style={[styles.section, divider]}>
        <TeremText accessibilityRole="header" style={styles.sectionTitle}>В комплекте</TeremText>
        {product.kit.length ? product.kit.map(row => (
          <View key={row.id} style={styles.attribute}>
            <TeremText style={styles.kitName}>{row.name}</TeremText>
            <TeremText variant="label">{row.quantity} шт.</TeremText>
          </View>
        )) : <TeremText>Комплект не указан.</TeremText>}
      </View>
    </>
  );
}

export function ProductDetailScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ id?: string | string[] }>();
  const id = typeof params.id === 'string' ? params.id : '';
  const insets = useSafeAreaInsets();
  const [period, setPeriod] = useState<CatalogTariff['periodCode']>('hour');
  const { data: product, loading, error, reload } = useCatalogProduct(id);
  const goBack = () => router.canGoBack() ? router.back() : router.replace('/');

  return (
    <ScreenFrame>
      <View style={styles.content}>
        <View style={styles.header}>
          <BackButton label="Каталог" onPress={goBack} />
          <RefreshButton loading={loading} onRefresh={reload} />
        </View>
        <ScrollView showsVerticalScrollIndicator={false}
          contentContainerStyle={[styles.scroll, { paddingBottom: insets.bottom + uiSpacing.xl }]}>
          {product ? (
            <ProductInfo key={product.id} product={product} period={period} onPeriodChange={setPeriod} />
          ) : loading ? (
            <ActivityIndicator style={styles.loading} size="large" color={uiColors.orange} accessibilityLabel="Загружаем товар" />
          ) : error ? (
            <FailureState title="Товар недоступен" message="Проверьте соединение и повторите попытку." onRetry={reload} />
          ) : <FailureState title="Товар не найден" />}
        </ScrollView>
      </View>
    </ScreenFrame>
  );
}

const styles = StyleSheet.create({
  content: { flex: 1, paddingHorizontal: uiSpacing.lg, width: '100%', maxWidth: 560, alignSelf: 'center' },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: uiSpacing.xs },
  loading: { marginVertical: uiSpacing.xxl },
  scroll: { gap: uiSpacing.lg },
  summary: { gap: uiSpacing.sm },
  meta: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: uiSpacing.sm },
  title: { fontSize: 21, lineHeight: 27, textTransform: 'uppercase' },
  location: { flexDirection: 'row', alignItems: 'center', gap: uiSpacing.xs },
  locationLabel: { flex: 1, lineHeight: 20 },
  note: { textAlign: 'center' },
  section: { borderTopWidth: 1, paddingTop: uiSpacing.lg, gap: uiSpacing.md },
  sectionTitle: { fontWeight: '700', fontSize: 19, lineHeight: 24 },
  attribute: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: uiSpacing.md },
  value: { flexShrink: 1, textAlign: 'right' },
  kitName: { flex: 1 },
});
