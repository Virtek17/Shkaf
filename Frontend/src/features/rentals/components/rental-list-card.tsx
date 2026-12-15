import { StyleSheet, View } from 'react-native';
import { uiColors, uiSpacing } from '@/shared/theme/terem-tokens';
import { useTheme } from '@/shared/theme/use-theme';
import { MotionPressable } from '@/shared/ui/motion-pressable';
import { TeremCard } from '@/shared/ui/terem-card';
import { TeremText } from '@/shared/ui/terem-text';
import type { Rental } from '../api/rental-api';
import { RentalIcon } from './presentation/rental-icon';

type Props = {
  rental: Rental;
  statusLabel: string;
  price: string;
  onOpen: () => void;
};

function rentalDate(rental: Rental) {
  const { status, closedAt, pickupExpiresAt, reservationExpiresAt } = rental;
  if (closedAt && Number.isFinite(Date.parse(closedAt))) {
    return new Date(closedAt).toLocaleDateString('ru-RU', {
      day: 'numeric', month: 'short', year: 'numeric',
    });
  }
  const deadline = status === 'reserved' ? reservationExpiresAt
    : status === 'waiting_pickup' ? pickupExpiresAt : null;
  if (!deadline || !Number.isFinite(Date.parse(deadline))) return null;
  const date = new Date(deadline).toLocaleString('ru-RU', {
    day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit',
  });
  return `${status === 'reserved' ? 'Бронь до' : 'Получить до'} ${date}`;
}

export function RentalListCard({ rental, statusLabel, price, onOpen }: Props) {
  const theme = useTheme();
  const date = rentalDate(rental);
  const statusColor = rental.closedAt ? theme.textSecondary
    : rental.status === 'active' ? uiColors.success : uiColors.orange;
  return (
    <MotionPressable
      accessibilityRole="button"
      accessibilityLabel={[rental.product.name, statusLabel, date, price].filter(Boolean).join(', ')}
      accessibilityHint="Открыть подробности аренды"
      depth={2}
      onPress={onOpen}
    >
      <TeremCard style={styles.card}>
        <View style={styles.status}>
          <View style={[styles.dot, { backgroundColor: statusColor }]} />
          <TeremText variant="label" style={styles.statusLabel}>{statusLabel}</TeremText>
        </View>
        <TeremText style={styles.name}>{rental.product.name}</TeremText>
        {date ? (
          <View style={styles.date}>
            <RentalIcon name="clock" size={16} color={theme.textSecondary} />
            <TeremText style={[styles.dateText, { color: theme.textSecondary }]}>{date}</TeremText>
          </View>
        ) : null}
        <View style={[styles.footer, { borderTopColor: theme.border }]}>
          <TeremText style={styles.price}>{price}</TeremText>
          <RentalIcon name="arrow" color={theme.accentText} />
        </View>
      </TeremCard>
    </MotionPressable>
  );
}

const styles = StyleSheet.create({
  card: { padding: uiSpacing.lg, gap: uiSpacing.sm },
  status: { flexDirection: 'row', alignItems: 'center', gap: uiSpacing.sm },
  dot: { width: 8, height: 8 },
  statusLabel: { flex: 1, textTransform: 'uppercase', fontSize: 12, letterSpacing: 0.4 },
  name: { fontWeight: '700', fontSize: 20, lineHeight: 26 },
  date: { flexDirection: 'row', alignItems: 'center', gap: uiSpacing.xs },
  dateText: { flex: 1, fontSize: 14, lineHeight: 20 },
  footer: {
    marginTop: uiSpacing.xs,
    paddingTop: uiSpacing.md,
    borderTopWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: uiSpacing.sm,
  },
  price: { flex: 1, fontSize: 18, fontWeight: '800', fontVariant: ['tabular-nums'] },
});
