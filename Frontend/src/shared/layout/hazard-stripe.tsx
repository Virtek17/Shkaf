import { uiColors } from "@/shared/theme/terem-tokens";
import { useId } from "react";
import { StyleSheet, View } from "react-native";
import Svg, { Defs, Path, Pattern, Rect } from "react-native-svg";

export const hazardStripeHeight = 9;

/** Повторяющийся рисунок сохраняет размер диагоналей при любой ширине экрана. */
export function HazardStripe() {
  const id = `hazard-${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;
  return (
    <View
      pointerEvents="none"
      accessible={false}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={styles.stripe}
    >
      <Svg width="100%" height="100%">
        <Defs>
          <Pattern id={id} width={28} height={hazardStripeHeight} patternUnits="userSpaceOnUse">
            <Rect width={28} height={hazardStripeHeight} fill={uiColors.orange} />
            <Path d="M9 0H23L14 9H0Z" fill={uiColors.ink} />
          </Pattern>
        </Defs>
        <Rect width="100%" height="100%" fill={`url(#${id})`} />
      </Svg>
    </View>
  );
}

const styles = StyleSheet.create({
  stripe: {
    height: hazardStripeHeight,
    flexShrink: 0,
    overflow: "hidden",
    backgroundColor: uiColors.orange,
  },
});
