import { StyleSheet, View } from 'react-native';
import Animated, { FadeIn, useReducedMotion } from 'react-native-reanimated';
import { formatCatalogMoney, tariffPeriodLabel, type CatalogTariff } from '@/entities/product';
import { uiMotion, uiSpacing } from '@/shared/theme/terem-tokens';
import { useTheme } from '@/shared/theme/use-theme';
import { TeremChoiceGroup } from '@/shared/ui/terem-choice-group';
import { TeremText } from '@/shared/ui/terem-text';

type ProductTariffsProps = {
  tariffs: readonly CatalogTariff[];
  period: CatalogTariff['periodCode'];
  onChange: (period: CatalogTariff['periodCode']) => void;
};

export function ProductTariffs({ tariffs, period, onChange }: ProductTariffsProps) {
  const reduced = useReducedMotion();
  const theme = useTheme();
  const selected = tariffs.find(tariff => tariff.periodCode === period) ?? tariffs[0];

  if (!selected) return <TeremText>Действующих тарифов пока нет.</TeremText>;

  return (
    <View style={styles.section}>
      <View style={styles.row}>
        <TeremText variant="label" style={styles.title}>Срок аренды</TeremText>
        <View accessible accessibilityLiveRegion="polite" accessibilityLabel={`Итого ${formatCatalogMoney(selected.amountMinor)}`}>
          <Animated.View key={selected.periodCode} entering={reduced ? undefined : FadeIn.duration(uiMotion.settle)}>
            <TeremText style={styles.amount}>
              <TeremText variant="caption" style={{ color: theme.textSecondary }}>Итого  </TeremText>
              {formatCatalogMoney(selected.amountMinor)}
            </TeremText>
          </Animated.View>
        </View>
      </View>
      <TeremChoiceGroup
        options={tariffs.map(tariff => ({ value: tariff.periodCode, label: tariffPeriodLabel(tariff) }))}
        value={selected.periodCode}
        onChange={onChange}
        accessibilityLabel="Срок аренды"
      />
    </View>
  );
}

const styles = StyleSheet.create({
  section: { gap: uiSpacing.sm },
  title: { fontSize: 17, lineHeight: 24 },
  row: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: uiSpacing.sm },
  amount: { fontSize: 24, lineHeight: 30, fontWeight: '800', fontVariant: ['tabular-nums'] },
});
