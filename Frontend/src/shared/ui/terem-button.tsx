import {
  uiFonts,
  uiSizes,
  uiRadius,
  uiSpacing,
} from "@/shared/theme/terem-tokens";
import { useTheme } from "@/shared/theme/use-theme";
import type { ReactNode } from "react";
import {
  StyleSheet,
  Text,
  View,
  type PressableProps,
  type StyleProp,
  type TextStyle,
} from "react-native";

import { DirectionIcon } from './direction-icon';
import { MotionPressable } from './motion-pressable';

type TeremButtonProps = Omit<
  PressableProps,
  "children" | "style" | "accessibilityLabel"
> & {
  icon?: ReactNode;
  variant?: "primary" | "secondary" | "accent" | "mini";
  trailingArrow?: boolean;
  compact?: boolean;
  labelStyle?: StyleProp<TextStyle>;
} & (
    | { label: string; accessibilityLabel?: string }
    | { label?: undefined; accessibilityLabel: string }
  );

export function TeremButton({
  label,
  icon,
  accessibilityLabel,
  variant = "primary",
  trailingArrow = false,
  compact = false,
  disabled,
  labelStyle,
  ...props
}: TeremButtonProps) {
  const theme = useTheme();
  const iconOnly = !label;
  const showArrow = trailingArrow && !iconOnly && !disabled;
  const secondary = variant === "secondary";
  const accent = variant === "accent";
  const backgroundColor = disabled ? theme.backgroundSelected
    : accent ? theme.action : secondary ? theme.surface : theme.text;
  const borderColor = secondary && !disabled ? theme.border : backgroundColor;
  const labelColor = disabled ? theme.textSecondary
    : accent || secondary ? theme.text : theme.background;

  return (
    <MotionPressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      disabled={disabled}
      style={[
        styles.base,
        { backgroundColor, borderColor },
        compact && styles.compact,
        iconOnly && styles.iconOnly,
        showArrow && styles.withArrow,
      ]}
      {...props}
    >
      {icon}
      {label ? (
        <Text
          numberOfLines={2}
          adjustsFontSizeToFit
          minimumFontScale={0.8}
          style={[styles.label, { color: labelColor }, showArrow && styles.actionLabel, compact && styles.compactLabel, labelStyle]}
        >
          {label.toLocaleUpperCase("ru-RU")}
        </Text>
      ) : null}
      {showArrow ? (
        <View style={styles.arrow}>
          <DirectionIcon direction="forward" size={23} color={labelColor} />
        </View>
      ) : null}
    </MotionPressable>
  );
}

const styles = StyleSheet.create({
  base: {
    minHeight: uiSizes.button,
    borderRadius: uiRadius.control,
    borderWidth: uiSizes.border,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: uiSpacing.lg,
    paddingVertical: uiSpacing.sm,
    gap: uiSpacing.sm,
  },
  compact: { minHeight: uiSizes.touch, paddingHorizontal: uiSpacing.sm },
  iconOnly: {
    width: uiSizes.touch,
    height: uiSizes.touch,
    minHeight: uiSizes.touch,
    paddingHorizontal: 0,
  },
  withArrow: { paddingLeft: uiSpacing.lg, paddingRight: uiSizes.touch },
  label: {
    fontFamily: uiFonts.display,
    fontSize: 16,
    flexGrow: 1,
    flexShrink: 1,
    minWidth: 0,
    textAlign: "center",
    includeFontPadding: true,
  },
  actionLabel: { textAlign: "left" },
  compactLabel: { fontSize: 14 },
  arrow: {
    position: "absolute",
    right: uiSpacing.lg,
  },
});
