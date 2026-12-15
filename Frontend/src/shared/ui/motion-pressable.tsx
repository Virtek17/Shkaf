import { type ComponentProps } from 'react';
import { Pressable, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { uiMotion } from '@/shared/theme/terem-tokens';

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

type Props = Omit<ComponentProps<typeof Pressable>, 'style'> & {
  style?: StyleProp<ViewStyle>;
  depth?: number;
};

/** Keep the hit target in the layout while the surface settles into its shadow. */
export function MotionPressable({ depth = 0, style, onPressIn, onPressOut, disabled, ...props }: Props) {
  const pressure = useSharedValue(0);
  const feedback = useAnimatedStyle(() => {
    const progress = disabled ? 0 : pressure.get();
    return {
      opacity: 1 - progress * 0.14,
      transform: [
        { translateX: depth * progress },
        { translateY: depth * progress },
        { scale: 1 - (depth ? 0.012 : 0.032) * progress },
      ],
    };
  });

  return <AnimatedPressable
    {...props}
    disabled={disabled}
    style={[style, feedback]}
    onPressIn={event => {
      pressure.set(withTiming(1, { duration: uiMotion.press }));
      onPressIn?.(event);
    }}
    onPressOut={event => {
      pressure.set(withTiming(0, { duration: uiMotion.settle }));
      onPressOut?.(event);
    }}
  />;
}
