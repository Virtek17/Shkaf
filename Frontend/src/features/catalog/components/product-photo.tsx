import { Image } from 'expo-image';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useTheme } from '@/shared/theme/use-theme';
import { TeremText } from '@/shared/ui/terem-text';

export function ProductPhoto(props: { uri: string | null; name: string }) {
  return <PhotoContent key={props.uri ?? 'empty'} {...props} />;
}
function PhotoContent({ uri, name }: { uri: string | null; name: string }) {
  const [failed, setFailed] = useState(false);
  const theme = useTheme();
  if (!uri || failed) return <View style={[styles.placeholder, { borderColor: theme.textSecondary }]}>
    <TeremText variant="caption" style={{ color: theme.textSecondary }}>{failed ? 'Фото недоступно' : 'Фото пока нет'}</TeremText>
    {failed ? <Pressable accessibilityRole="button" accessibilityLabel="Повторить загрузку фото" onPress={() => setFailed(false)} style={styles.retry}><TeremText variant="caption" accent>Повторить</TeremText></Pressable> : null}
  </View>;
  return <Image source={{ uri }} style={styles.image} contentFit="contain" alt={name} onError={() => setFailed(true)} />;
}
const styles = StyleSheet.create({
  image: { width: '100%', height: '100%' },
  placeholder: { flex: 1, alignItems: 'center', justifyContent: 'center', borderWidth: 1, padding: 8 },
  retry: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 8 },
});
