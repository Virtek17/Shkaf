import { Image } from 'expo-image';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';
import { uiMotion, uiSizes, uiSpacing } from '@/shared/theme/terem-tokens';
import { useTheme } from '@/shared/theme/use-theme';
import { MotionPressable } from '@/shared/ui/motion-pressable';
import { TeremText } from '@/shared/ui/terem-text';
import type { ProductImage } from '../model/product-images';

type ProductPhotoProps = { uri: ProductImage | null; name: string };

export function ProductPhoto(props: ProductPhotoProps) {
  return <PhotoContent key={typeof props.uri === 'object' ? props.uri?.uri ?? 'empty' : props.uri} {...props} />;
}

function PhotoContent({ uri, name }: ProductPhotoProps) {
  const reduced = useReducedMotion();
  const [failed, setFailed] = useState(false);
  const theme = useTheme();
  if (!uri || failed) {
    return (
      <View style={[styles.placeholder, { backgroundColor: theme.backgroundElement }]}>
        <TeremText variant="caption" style={{ color: theme.textSecondary }}>
          {failed ? 'Фото недоступно' : 'Фото пока нет'}
        </TeremText>
        {failed ? (
          <MotionPressable accessibilityRole="button" accessibilityLabel="Повторить загрузку фото"
            onPress={() => setFailed(false)} style={styles.retry}>
            <TeremText variant="caption" accent>Повторить</TeremText>
          </MotionPressable>
        ) : null}
      </View>
    );
  }
  return (
    <Image source={uri} transition={reduced ? 0 : uiMotion.settle} style={styles.image}
      contentFit="contain" alt={typeof uri !== 'string' ? `Иллюстрация: ${name}` : name}
      onError={() => setFailed(true)} />
  );
}

const styles = StyleSheet.create({
  image: { width: '100%', height: '100%' },
  placeholder: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: uiSpacing.sm },
  retry: { minHeight: uiSizes.touch, justifyContent: 'center', paddingHorizontal: uiSpacing.sm },
});
