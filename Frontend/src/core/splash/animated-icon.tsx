import * as SplashScreen from 'expo-splash-screen';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { FadeOut, useReducedMotion } from 'react-native-reanimated';
import { uiColors, uiMotion } from '@/shared/theme/terem-tokens';
import { BeriLogo } from '@/shared/ui/beri-logo';
import { TeremText } from '@/shared/ui/terem-text';

export function AnimatedSplashOverlay() {
  const [visible, setVisible] = useState(true);
  const reduced = useReducedMotion();
  if (!visible) return null;

  return (
    <Animated.View
      pointerEvents="none"
      aria-hidden={true}
      style={styles.overlay}
      exiting={reduced ? undefined : FadeOut.duration(uiMotion.enter)}
      onLayout={() => {
        SplashScreen.hide();
        setVisible(false);
      }}
    >
      <View style={styles.brand}>
        <BeriLogo color={uiColors.paper} width={196} />
        <TeremText variant="label" style={styles.motto}>Бери. Пользуйся. Возвращай.</TeremText>
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  overlay: {
    ...StyleSheet.absoluteFill,
    backgroundColor: uiColors.ink,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 1000,
  },
  brand: { alignItems: 'center', gap: 16 },
  motto: { color: uiColors.paper, textAlign: 'center' },
});
