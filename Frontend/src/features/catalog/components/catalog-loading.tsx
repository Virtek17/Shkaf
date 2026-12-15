import { StyleSheet, View } from 'react-native';
import { uiRadius, uiSpacing } from '@/shared/theme/terem-tokens';
import { useTheme } from '@/shared/theme/use-theme';
import { TeremCard } from '@/shared/ui/terem-card';

export function CatalogLoading() {
  const theme = useTheme();
  const fill = { backgroundColor: theme.backgroundElement };
  return (
    <View style={styles.row} accessible accessibilityLabel="Загружаем товары"
      accessibilityState={{ busy: true }} accessibilityLiveRegion="polite">
      {[0, 1].map(column => (
        <TeremCard key={column} style={styles.cell}>
          <View style={[styles.photo, fill]} />
          <View style={[styles.line, fill]} />
          <View style={[styles.line, styles.short, fill]} />
          <View style={[styles.price, fill]} />
        </TeremCard>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: uiSpacing.md },
  cell: { flex: 1, gap: uiSpacing.md, padding: uiSpacing.md },
  photo: { aspectRatio: 0.96, width: '100%', borderRadius: uiRadius.small },
  line: { height: 14, width: '95%', borderRadius: uiRadius.small },
  short: { width: '68%' },
  price: { height: 18, width: '50%', marginTop: uiSpacing.sm, borderRadius: uiRadius.small },
});
