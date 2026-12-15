import { useRouter } from 'expo-router';
import { StyleSheet, View } from 'react-native';
import { formatCatalogMoney, formatCatalogPrice, tariffPeriodLabel, type CatalogItem } from '@/entities/product';
import { uiColors, uiRadius, uiSpacing } from '@/shared/theme/terem-tokens';
import { useTheme } from '@/shared/theme/use-theme';
import { DirectionIcon } from '@/shared/ui/direction-icon';
import { MotionPressable } from '@/shared/ui/motion-pressable';
import { StatusBadge } from '@/shared/ui/status-badge';
import { TeremCard } from '@/shared/ui/terem-card';
import { TeremText } from '@/shared/ui/terem-text';
import { illustrations } from '../model/catalog-illustrations';
import { productImages } from '../model/product-images';
import { ProductPhoto } from './product-photo';

export function ProductCard({ product }: { product: CatalogItem }) {
  const router = useRouter();
  const theme = useTheme();
  const available = product.availability.status === 'available';
  const status = available ? 'Доступно' : 'Недоступно';
  const price = product.startingPrice;
  const cover = productImages(product, illustrations)[0] ?? null;

  return (
    <MotionPressable
      style={styles.item}
      depth={1}
      accessibilityRole="button"
      accessibilityLabel={[product.name, formatCatalogPrice(price), status, product.pickupPoint.name].join(', ')}
      onPress={() => router.push({ pathname: '/product/[id]', params: { id: product.id } })}
    >
      <TeremCard style={styles.card}>
        <View style={[styles.photo, { borderBottomColor: theme.border }]}>
          <View style={styles.status}>
            <StatusBadge label={status} tone={available ? 'available' : 'unavailable'} />
          </View>
          <View style={styles.art}><ProductPhoto uri={cover} name={product.name} /></View>
        </View>
        <View style={styles.info}>
          <TeremText variant="label" style={styles.title} numberOfLines={3}>{product.name}</TeremText>
          <TeremText variant="caption" numberOfLines={1} style={[styles.point, { color: theme.textSecondary }]}>
            {product.pickupPoint.name}
          </TeremText>
          <View style={styles.priceRow}>
            <TeremText style={styles.price}>
              {price ? formatCatalogMoney(price.amountMinor) : 'Нет тарифа'}
              {price ? (
                <TeremText variant="caption" style={[styles.unit, { color: theme.textSecondary }]}>
                  {' / '}{tariffPeriodLabel(price).toLocaleLowerCase('ru-RU')}
                </TeremText>
              ) : null}
            </TeremText>
            <DirectionIcon direction="open" size={18} color={uiColors.orange} />
          </View>
        </View>
      </TeremCard>
    </MotionPressable>
  );
}

const styles = StyleSheet.create({
  item: { flex: 1, minWidth: 0 },
  card: { flex: 1 },
  photo: {
    backgroundColor: uiColors.paper,
    borderTopLeftRadius: uiRadius.card - 1,
    borderTopRightRadius: uiRadius.card - 1,
    borderBottomWidth: 1,
    overflow: 'hidden',
  },
  status: { paddingHorizontal: uiSpacing.sm, paddingTop: uiSpacing.sm },
  art: { alignSelf: 'center', width: '100%', aspectRatio: 1.24 },
  info: { flex: 1, padding: uiSpacing.md, gap: uiSpacing.xs },
  title: { fontSize: 15, lineHeight: 19, minHeight: 38, fontWeight: '700' },
  point: { marginTop: 'auto' },
  priceRow: { paddingTop: uiSpacing.xs, flexDirection: 'row', alignItems: 'center', gap: uiSpacing.xs },
  price: { flex: 1, fontSize: 18, lineHeight: 23, fontWeight: '800', fontVariant: ['tabular-nums'] },
  unit: { fontWeight: '500' },
});
