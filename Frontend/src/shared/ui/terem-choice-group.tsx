import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, { useAnimatedStyle, withTiming } from 'react-native-reanimated';
import { uiMotion, uiRadius, uiSizes, uiSpacing, uiType } from '@/shared/theme/terem-tokens';
import { useTheme } from '@/shared/theme/use-theme';
import { MotionPressable } from './motion-pressable';

type Choice<T extends string> = { value: T; label: string };
type TeremChoiceGroupProps<T extends string> = {
  options: readonly Choice<T>[];
  value: T;
  onChange: (value: T) => void;
  accessibilityLabel: string;
  renderIcon?: (value: T, color: string) => React.ReactNode;
};

export function TeremChoiceGroup<T extends string>({ options, value, onChange, accessibilityLabel, renderIcon }: TeremChoiceGroupProps<T>) {
  const theme = useTheme();
  const [width, setWidth] = useState(0);
  const index = options.findIndex(option => option.value === value);
  const step = width / Math.max(1, options.length);
  const position = useAnimatedStyle(() => ({
    transform: [{ translateX: withTiming(index * step, { duration: uiMotion.settle }) }],
  }));

  return (
    <View accessibilityRole="radiogroup" accessibilityLabel={accessibilityLabel}
      style={[styles.row, { backgroundColor: theme.backgroundElement }]}
      onLayout={event => setWidth(event.nativeEvent.layout.width)}>
      {index >= 0 && width > 0 ? (
        <Animated.View pointerEvents="none" style={[styles.indicator, { width: step }, position]}>
          <View style={[styles.highlight, { backgroundColor: theme.action }]} />
        </Animated.View>
      ) : null}
      {options.map(option => {
        const selected = option.value === value;
        return (
          <MotionPressable key={option.value} accessibilityRole="radio" accessibilityLabel={option.label}
            aria-checked={selected} accessibilityState={{ checked: selected, selected }}
            onPress={() => onChange(option.value)} style={styles.option}>
            {renderIcon?.(option.value, theme.text)}
            <Text style={[styles.label, { color: theme.text }]}>{option.label}</Text>
          </MotionPressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', borderRadius: uiRadius.card, overflow: 'hidden' },
  option: {
    minHeight: uiSizes.touch, flex: 1, flexDirection: 'row', gap: 6,
    justifyContent: 'center', alignItems: 'center', padding: uiSpacing.xs,
  },
  label: { ...uiType.label, textAlign: 'center', flexShrink: 1 },
  indicator: { position: 'absolute', top: 0, bottom: 0, left: 0, padding: 3 },
  highlight: { flex: 1, borderRadius: uiRadius.control },
});
