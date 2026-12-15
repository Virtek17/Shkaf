import { useRef, useState } from 'react';
import { FlatList, StyleSheet, View } from 'react-native';
import Animated, { useAnimatedStyle, useReducedMotion, withTiming } from 'react-native-reanimated';
import { uiColors, uiMotion, uiRadius, uiSizes, uiSpacing } from '@/shared/theme/terem-tokens';
import { useTheme } from '@/shared/theme/use-theme';
import { DirectionIcon } from '@/shared/ui/direction-icon';
import { MotionPressable } from '@/shared/ui/motion-pressable';
import { TeremText } from '@/shared/ui/terem-text';
import type { ProductImage } from '../model/product-images';
import { ProductPhoto } from './product-photo';

const photoRatio = 1.4;

function PageMark({ active }: { active: boolean }) {
  const shape = useAnimatedStyle(() => ({
    width: withTiming(active ? 20 : 6, { duration: uiMotion.settle }),
  }));
  return <Animated.View style={[styles.mark, { backgroundColor: active ? uiColors.orange : uiColors.disabled }, shape]} />;
}

function GalleryArrow({ previous, disabled, onPress }: { previous: boolean; disabled: boolean; onPress: () => void }) {
  return (
    <MotionPressable accessibilityRole="button"
      accessibilityLabel={previous ? 'Предыдущее фото' : 'Следующее фото'}
      accessibilityState={{ disabled }} disabled={disabled} onPress={onPress} style={styles.control}>
      <DirectionIcon direction={previous ? 'back' : 'forward'} color={disabled ? uiColors.disabled : uiColors.ink} />
    </MotionPressable>
  );
}

export function ProductGallery({ urls, name }: { urls: readonly ProductImage[]; name: string }) {
  const reduced = useReducedMotion();
  const theme = useTheme();
  const [width, setWidth] = useState(0);
  const [index, setIndex] = useState(0);
  const list = useRef<FlatList<ProductImage>>(null);
  const multiple = urls.length > 1;
  const sample = urls.length > 0 && typeof urls[0] !== 'string';
  const position = `Фото ${index + 1} из ${urls.length}`;

  function move(next: number) {
    list.current?.scrollToOffset({ offset: next * width, animated: !reduced });
    setIndex(next);
  }

  return (
    <View style={[styles.gallery, { borderColor: theme.border }]}>
      <View style={styles.frame} onLayout={event => setWidth(event.nativeEvent.layout.width)}>
        {!multiple ? <ProductPhoto uri={urls[0] ?? null} name={name} /> : width > 0 ? (
          <FlatList
            key={width}
            ref={list}
            horizontal
            pagingEnabled
            showsHorizontalScrollIndicator={false}
            initialNumToRender={2}
            windowSize={3}
            data={urls}
            keyExtractor={(_, i) => String(i)}
            initialScrollIndex={index}
            getItemLayout={(_, i) => ({ length: width, offset: i * width, index: i })}
            onMomentumScrollEnd={event => {
              const page = Math.round(event.nativeEvent.contentOffset.x / width);
              setIndex(Math.min(urls.length - 1, Math.max(0, page)));
            }}
            renderItem={({ item, index: i }) => (
              <View style={{ width, height: width / photoRatio }}>
                <ProductPhoto uri={item} name={`${name}, фото ${i + 1}`} />
              </View>
            )}
          />
        ) : null}
      </View>
      {multiple ? (
        <View style={styles.controls}>
          <GalleryArrow previous disabled={index === 0} onPress={() => move(index - 1)} />
          <View style={styles.pages} accessibilityLiveRegion="polite" accessible accessibilityLabel={position}>
            {urls.length <= 6 ? urls.map((_, i) => <PageMark key={i} active={i === index} />)
              : <TeremText variant="caption" style={styles.note}>{position}</TeremText>}
          </View>
          <GalleryArrow previous={false} disabled={index === urls.length - 1} onPress={() => move(index + 1)} />
        </View>
      ) : null}
      {sample ? <TeremText variant="caption" style={styles.note}>Иллюстрация товара</TeremText> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  gallery: {
    overflow: 'hidden', backgroundColor: uiColors.paper, borderColor: uiColors.grid,
    borderWidth: 1, borderRadius: uiRadius.card, paddingVertical: uiSpacing.sm,
  },
  frame: { width: '100%', aspectRatio: photoRatio },
  controls: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: uiSpacing.sm },
  control: { width: uiSizes.touch, height: uiSizes.touch, alignItems: 'center', justifyContent: 'center' },
  pages: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  mark: { height: 6, borderRadius: 3 },
  note: { textAlign: 'center', color: uiColors.muted },
});
