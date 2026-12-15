import { StyleSheet } from 'react-native';
import { TeremText } from './terem-text';

export function ScreenHeader({ title }: { title: string }) {
  return <TeremText accessibilityRole="header" variant="section" style={styles.title}>
    {title}
  </TeremText>;
}

const styles = StyleSheet.create({
  title: { fontSize: 26, lineHeight: 32, textTransform: 'uppercase' },
});
