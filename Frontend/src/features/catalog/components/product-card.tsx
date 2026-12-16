import { useRouter } from 'expo-router';
import { StyleSheet, View } from 'react-native';
import { formatCatalogMoney, formatCatalogPrice, tariffPeriodLabel, type CatalogItem } from '@/entities/product';
import { uiColors, uiSizes, uiSpacing } from '@/shared/theme/terem-tokens';
import { useTheme } from '@/shared/theme/use-theme';
import { DirectionIcon } from '@/shared/ui/direction-icon';
import { MotionPressable } from '@/shared/ui/motion-pressable';
import { StatusBadge } from '@/shared/ui/status-badge';
import { TeremCard } from '@/shared/ui/terem-card';
import { TeremText } from '@/shared/ui/terem-text';
import { illustrations } from '../model/catalog-illustrations';
import { productImages } from '../model/product-images';
import { ProductPhoto } from './product-photo';

export function ProductCard({ product, compact }: { product: CatalogItem; compact: boolean }) {
  const router = useRouter();
  const theme = useTheme();
  const available = product.availability.status === 'available';
  const status = available ? 'Доступно' : 'Недоступно';
  const price = product.startingPrice;
  const cover = productImages(product, illustrations)[0] ?? null;

  return (
    <MotionPressable
      style={styles.item}
      depth={2}
      accessibilityRole="button"
      accessibilityLabel={[product.name, formatCatalogPrice(price), status, product.pickupPoint.name].join(', ')}
      onPress={() => router.push({ pathname: '/product/[id]', params: { id: product.id } })}
    >
      <TeremCard style={styles.card}>
        <View style={[styles.photo, { borderBottomColor: theme.outline }]}>
          <View style={styles.status}>
            <StatusBadge label={status} tone={available ? 'available' : 'unavailable'} />
          </View>
          <View style={styles.art}><ProductPhoto uri={cover} name={product.name} /></View>
        </View>
        <View style={styles.info}>
          <TeremText variant="label" style={[styles.title, compact && styles.compactTitle]} numberOfLines={3}>
            {product.name}
          </TeremText>
          <TeremText variant="caption" numberOfLines={1} style={[styles.point, { color: theme.textSecondary }]}>
            {product.pickupPoint.name}
          </TeremText>
        </View>
        <View style={styles.priceRow}>
          <TeremText style={[styles.price, compact && styles.compactPrice]}>
            {price ? formatCatalogMoney(price.amountMinor) : 'Нет тарифа'}
            {price ? (
              <TeremText variant="caption" style={styles.unit}>
                {' /\u00A0'}{tariffPeriodLabel(price).toLocaleLowerCase('ru-RU').replaceAll(' ', '\u00A0')}
              </TeremText>
            ) : null}
          </TeremText>
          <View style={[styles.open, compact && styles.compactOpen, { backgroundColor: theme.action }]}>
            <DirectionIcon direction="open" size={20} color={theme.onAction} />
          </View>
        </View>
      </TeremCard>
    </MotionPressable>
  );
}

const styles = StyleSheet.create({
  item: { flex: 1, minWidth: 0 },
  card: { flex: 1 },
  photo: { backgroundColor: uiColors.paper, borderBottomWidth: uiSizes.border },
  status: { alignItems: 'flex-start' },
  art: { alignSelf: 'center', width: '100%', aspectRatio: 1.22 },
  info: { flex: 1, padding: 10, gap: uiSpacing.xs },
  title: { fontSize: 15, lineHeight: 18, minHeight: 36, fontWeight: '800', letterSpacing: -0.15 },
  compactTitle: { fontSize: 14 },
  point: { marginTop: 'auto' },
  priceRow: { flexDirection: 'row', backgroundColor: uiColors.ink, minHeight: 38 },
  price: {
    flex: 1, alignSelf: 'center', paddingHorizontal: uiSpacing.sm, paddingVertical: uiSpacing.xs,
    fontSize: 18, lineHeight: 22, fontWeight: '900', fontVariant: ['tabular-nums'], color: uiColors.paper,
  },
  compactPrice: { fontSize: 16, paddingHorizontal: 6 },
  unit: { fontWeight: '500', color: '#D0D0D0' },
  open: { width: 36, justifyContent: 'center', alignItems: 'center' },
  compactOpen: { width: 30 },
});
