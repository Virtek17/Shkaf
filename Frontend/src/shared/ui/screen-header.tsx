import { StyleSheet, View } from 'react-native';
import { uiSpacing } from '@/shared/theme/terem-tokens';
import { BrandSlashes } from './brand-slashes';
import { TeremText } from './terem-text';

export function ScreenHeader({ title }: { title: string }) {
  const long = title.length > 10;
  return (
    <View style={styles.row}>
      <TeremText accessibilityRole="header" variant="section" style={[styles.title, long && styles.long]}>
        {title}
      </TeremText>
      <BrandSlashes height={long ? 18 : 22} />
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: uiSpacing.sm },
  title: { flexShrink: 1, fontSize: 30, lineHeight: 36, textTransform: 'uppercase' },
  long: { fontSize: 25, lineHeight: 31 },
});
