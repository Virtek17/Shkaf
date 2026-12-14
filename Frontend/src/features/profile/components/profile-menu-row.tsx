import { Pressable, StyleSheet } from 'react-native';
import { TeremText } from '@/shared/ui/terem-text';
import { useTheme } from '@/shared/theme/use-theme';
export function ProfileMenuRow({ title, number, onPress }: { title: string; number: string; onPress: () => void }) {
 const theme = useTheme();
 return <Pressable accessibilityRole="button" onPress={onPress} style={({ pressed }) => [styles.row, { borderBottomColor: theme.text, opacity: pressed ? 0.65 : 1 }]}>
  <TeremText variant="label" accent>{number}</TeremText>
  <TeremText style={styles.title}>{title}</TeremText><TeremText style={styles.arrow}>›</TeremText>
 </Pressable>;
}
const styles = StyleSheet.create({ row: { minHeight: 60, flexDirection: 'row', gap: 16, alignItems: 'center', borderBottomWidth: 1 }, title: { flex: 1 }, arrow: { fontSize: 30 } });
