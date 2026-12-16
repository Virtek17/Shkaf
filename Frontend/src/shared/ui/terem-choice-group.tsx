import { StyleSheet, Text, View } from 'react-native';
import { uiRadius, uiSizes, uiSpacing, uiType } from '@/shared/theme/terem-tokens';
import { useTheme } from '@/shared/theme/use-theme';
import { MotionPressable } from './motion-pressable';
import { SelectionHighlight } from './selection-highlight';

type Choice<T extends string> = { value: T; label: string };
type TeremChoiceGroupProps<T extends string> = {
  options: readonly Choice<T>[];
  value: T;
  onChange: (value: T) => void;
  accessibilityLabel: string;
  columns?: number;
  renderIcon?: (value: T, color: string) => React.ReactNode;
};

export function TeremChoiceGroup<T extends string>({
  options, value, onChange, accessibilityLabel, columns = options.length, renderIcon,
}: TeremChoiceGroupProps<T>) {
  const theme = useTheme();
  const columnCount = Math.max(1, Math.min(options.length, Math.trunc(columns)));
  const width = `${100 / columnCount}%` as const;

  return (
    <View accessibilityRole="radiogroup" accessibilityLabel={accessibilityLabel}
      style={[styles.group, { borderColor: theme.outline, backgroundColor: theme.surface }]}>
      {options.map((option, i) => {
        const selected = option.value === value;
        const color = selected ? theme.onAction : theme.text;
        return (
          <MotionPressable key={option.value} accessibilityRole="radio" accessibilityLabel={option.label}
            aria-checked={selected} accessibilityState={{ checked: selected, selected }}
            onPress={() => onChange(option.value)}
            style={[styles.option, {
              width, borderColor: theme.outline,
              borderLeftWidth: i % columnCount === 0 ? 0 : uiSizes.border,
              borderTopWidth: i < columnCount ? 0 : uiSizes.border,
            }]}>
            {selected ? <SelectionHighlight /> : null}
            {renderIcon ? <View pointerEvents="none">{renderIcon(option.value, color)}</View> : null}
            <Text style={[styles.label, { color }]}>{option.label}</Text>
          </MotionPressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  group: { flexDirection: 'row', flexWrap: 'wrap', borderWidth: uiSizes.border, borderRadius: uiRadius.control, overflow: 'hidden' },
  option: {
    minHeight: uiSizes.touch, flexDirection: 'row', gap: 6,
    justifyContent: 'center', alignItems: 'center', padding: uiSpacing.xs,
  },
  label: {
    ...uiType.label, fontWeight: '800', fontSize: 12, textTransform: 'uppercase',
    letterSpacing: 0.2, textAlign: 'center', flexShrink: 1,
  },
});
