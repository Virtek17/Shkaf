import { useRef, useState } from 'react';
import { FlatList, Pressable, StyleSheet, View } from 'react-native';
import { TeremText } from '@/shared/ui/terem-text';
import { ProductPhoto } from './product-photo';

export function ProductGallery({ urls, name }: { urls: string[]; name: string }) {
  const [width, setWidth] = useState(0);
  const [index, setIndex] = useState(0);
  const list = useRef<FlatList<string>>(null);
  function move(next: number) {
    list.current?.scrollToOffset({ offset: next * width, animated: true });
    setIndex(next);
  }
  return <View>
    <View style={styles.frame} onLayout={event => setWidth(event.nativeEvent.layout.width)}>
      {!urls.length ? <ProductPhoto uri={null} name={name} /> : width > 0 ? <FlatList
        key={width} ref={list} horizontal pagingEnabled showsHorizontalScrollIndicator={false}
        data={urls} keyExtractor={(uri, i) => `${i}:${uri}`}
        initialScrollIndex={Math.min(index, urls.length - 1)}
        getItemLayout={(_, i) => ({ length: width, offset: i * width, index: i })}
        onMomentumScrollEnd={event => setIndex(Math.min(urls.length - 1, Math.max(0, Math.round(event.nativeEvent.contentOffset.x / width))))}
        renderItem={({ item, index: i }) => <View style={{ width, height: width }}><ProductPhoto uri={item} name={`${name}, фото ${i + 1}`} /></View>}
      /> : null}
    </View>
    {urls.length > 1 ? <View style={styles.controls}>
      <Pressable accessibilityRole="button" accessibilityLabel="Предыдущее фото" accessibilityState={{ disabled: index === 0 }} disabled={index === 0} onPress={() => move(index - 1)} style={styles.control}><TeremText>←</TeremText></Pressable>
      <TeremText variant="caption" accessibilityLiveRegion="polite">Фото {index + 1} из {urls.length}</TeremText>
      <Pressable accessibilityRole="button" accessibilityLabel="Следующее фото" accessibilityState={{ disabled: index === urls.length - 1 }} disabled={index === urls.length - 1} onPress={() => move(index + 1)} style={styles.control}><TeremText>→</TeremText></Pressable>
    </View> : null}
  </View>;
}
const styles = StyleSheet.create({
  frame: { width: '100%', aspectRatio: 1, overflow: 'hidden' },
  controls: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  control: { minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
});
