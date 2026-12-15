import { AppProviders } from "@/core/providers/app-providers";
import { useFonts } from "expo-font";
import { useReducedMotion } from 'react-native-reanimated';
import { Stack } from "expo-router";
import * as SplashScreen from "expo-splash-screen";


import { AnimatedSplashOverlay } from "@/core/splash/animated-icon";

SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  const reduced = useReducedMotion();
  const [fontsLoaded, fontError] = useFonts({
    Lozung: require("../../assets/fonts/Lozung.otf"),
  });

  if (!fontsLoaded && !fontError) return null;

  return (
    <AppProviders>
      <AnimatedSplashOverlay />

      <Stack screenOptions={{ headerShown: false, animation: reduced ? "none" : "default" }}>
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="sign-in" />
        <Stack.Screen name="product/[id]" />
        <Stack.Screen name="checkout/[id]" />
        <Stack.Screen name="rental-flow/[id]" />
      </Stack>
    </AppProviders>
  );
}
