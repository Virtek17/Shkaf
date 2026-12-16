import { useLayoutEffect } from 'react';
import { StyleSheet } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { uiMotion } from '@/shared/theme/terem-tokens';
import { useTheme } from '@/shared/theme/use-theme';

export function SelectionHighlight() {
  const theme = useTheme();
  // Keep the fill behind the white label from the first frame of selection.
  const scale = useSharedValue(0.82);
  useLayoutEffect(() => {
    scale.set(withTiming(1, { duration: uiMotion.settle }));
  }, [scale]);
  const reveal = useAnimatedStyle(() => ({ transform: [{ scaleY: scale.get() }] }));

  return (
    <Animated.View pointerEvents="none"
      style={[StyleSheet.absoluteFill, { backgroundColor: theme.action }, reveal]} />
  );
}
