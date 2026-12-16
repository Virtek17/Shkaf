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

import Svg, { Path } from 'react-native-svg';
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
  const borderColor = secondary && !disabled ? theme.outline : backgroundColor;
  const raised = !disabled && !compact && !iconOnly && !secondary;
  const labelColor = disabled ? theme.textSecondary
    : accent ? theme.onAction : secondary ? theme.text : theme.background;

  return (
    <MotionPressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      disabled={disabled}
      depth={raised ? 2 : 0}
      style={[
        styles.base,
        { backgroundColor, borderColor },
        raised && {
          marginRight: uiSizes.shadow,
          marginBottom: uiSizes.shadow,
          boxShadow: `${uiSizes.shadow}px ${uiSizes.shadow}px 0 ${accent ? theme.shadow : theme.action}`,
        },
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
          style={[styles.label, showArrow && styles.actionLabel, compact && styles.compactLabel, labelStyle, { color: labelColor }]}
        >
          {label.toLocaleUpperCase("ru-RU")}
        </Text>
      ) : null}
      {showArrow ? (
        <View style={styles.arrow}>
          <Svg aria-hidden width={compact ? 30 : 40} height={22} viewBox="0 0 40 22">
            <Path fill={labelColor} d="M0 8h26V1l14 10-14 10v-7H0Z" />
          </Svg>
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
  withArrow: { paddingLeft: uiSpacing.lg, paddingRight: uiSizes.touch + uiSpacing.lg },
  label: {
    fontFamily: uiFonts.display,
    fontSize: 17,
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
