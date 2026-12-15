import { useState, type ReactNode } from 'react';
import { StyleSheet, Text, TextInput, View, type TextInputProps } from 'react-native';
import Animated, { useAnimatedStyle, withTiming } from 'react-native-reanimated';
import { uiColors, uiMotion, uiRadius, uiSizes, uiSpacing, uiType } from '@/shared/theme/terem-tokens';
import { useTheme } from '@/shared/theme/use-theme';

type TeremInputProps = TextInputProps & { label?: string; error?: string; leading?: ReactNode; trailing?: ReactNode };

export function TeremInput({ label, error, leading, trailing, onFocus, onBlur, style, ...props }: TeremInputProps) {
  const [focused, setFocused] = useState(false);
  const theme = useTheme();
  const focusStyle = useAnimatedStyle(() => ({
    opacity: withTiming(focused || error ? 1 : 0, { duration: uiMotion.settle }),
  }));

  return <View style={styles.wrapper}>
    {label ? <Text style={[uiType.label, { color: theme.text }]}>{label}</Text> : null}
    <View style={[styles.field, { borderColor: theme.outline, backgroundColor: theme.surface }]}>
      {leading}
      <TextInput
        accessibilityLabel={label ?? props.placeholder}
        placeholderTextColor={theme.textSecondary}
        selectionColor={uiColors.orange}
        {...props}
        style={[styles.input, { color: theme.text }, style]}
        onFocus={event => { setFocused(true); onFocus?.(event); }}
        onBlur={event => { setFocused(false); onBlur?.(event); }}
      />
      {trailing ? <View style={[styles.trailing, { borderLeftColor: theme.border }]}>{trailing}</View> : null}
      <Animated.View pointerEvents="none" style={[styles.ring, { borderColor: error ? uiColors.danger : uiColors.orange }, focusStyle]} />
    </View>
    {error ? <Text accessibilityRole="alert" style={[styles.error, { color: theme.errorText }]}>{error}</Text> : null}
  </View>;
}

const styles = StyleSheet.create({
  wrapper: { gap: uiSpacing.sm },
  field: { borderRadius: uiRadius.control, flexDirection: 'row', alignItems: 'center', borderWidth: uiSizes.border },
  trailing: { borderLeftWidth: uiSizes.border, alignSelf: 'stretch', justifyContent: 'center' },
  input: {
    flex: 1, minWidth: 0, minHeight: uiSizes.input - 2, paddingHorizontal: uiSpacing.md, fontSize: 16,
    outlineStyle: 'solid', outlineWidth: 0,
  },
  ring: { borderRadius: uiRadius.control, position: 'absolute', top: -1, bottom: -1, left: -1, right: -1, borderWidth: 2 },
  error: { ...uiType.caption, color: uiColors.danger },
});
