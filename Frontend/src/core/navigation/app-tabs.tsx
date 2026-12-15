import { usePathname } from 'expo-router';
import { TabList, TabSlot, TabTrigger, Tabs, type TabTriggerSlotProps } from 'expo-router/ui';
import { useLayoutEffect, useRef, type ComponentProps } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ScreenFrame } from '@/shared/layout/screen-frame';
import { screenLayout } from '@/shared/theme/screen-layout';
import { uiColors, uiMotion, uiSizes, uiSpacing, uiType } from '@/shared/theme/terem-tokens';
import { MaxContentWidth } from '@/shared/theme/theme';
import { useTheme } from '@/shared/theme/use-theme';
import { MotionPressable } from '@/shared/ui/motion-pressable';
import { TabIcon, type TabIconName } from './tab-icon';

const tabs = [
  { name: 'points', href: '/points', label: 'Пункты', icon: 'points' },
  { name: 'catalog', href: '/', label: 'Каталог', icon: 'catalog' },
  { name: 'rental', href: '/rental', label: 'Аренды', icon: 'rentals' },
  { name: 'profile', href: '/profile', label: 'Профиль', icon: 'profile' },
] as const;

export default function AppTabs() {
  const insets = useSafeAreaInsets();
  const theme = useTheme();

  return (
    <ScreenFrame bodyStyle={styles.content}>
      <Tabs style={styles.slot}>
        <TabContent />
        <TabList asChild>
          <View accessibilityRole="tablist" style={StyleSheet.flatten([styles.bar, {
            marginBottom: Math.max(insets.bottom, uiSpacing.md),
            borderColor: theme.outline,
          }])}>
            {tabs.map(tab => (
              <TabTrigger key={tab.name} name={tab.name} href={tab.href} asChild>
                <TabButton icon={tab.icon} label={tab.label} />
              </TabTrigger>
            ))}
          </View>
        </TabList>
      </Tabs>
    </ScreenFrame>
  );
}

// Animate the existing slot so lists keep their scroll positions and filters.
function TabContent() {
  const path = usePathname();
  const previous = useRef(path);
  const reduced = useReducedMotion();
  const progress = useSharedValue(1);

  useLayoutEffect(() => {
    const from = tabs.findIndex(tab => tab.href === previous.current);
    const to = tabs.findIndex(tab => tab.href === path);
    previous.current = path;
    if (reduced || from < 0 || to < 0 || from === to) return;
    progress.set(0);
    progress.set(withTiming(1, { duration: uiMotion.settle }));
  }, [path, progress, reduced]);

  const transition = useAnimatedStyle(() => ({
    opacity: 0.6 + 0.4 * progress.get(),
    transform: [{ translateY: 6 * (1 - progress.get()) }],
  }));

  return <Animated.View style={[styles.slot, transition]}>
    <TabSlot style={styles.slot} />
  </Animated.View>;
}

type TabButtonProps = Omit<TabTriggerSlotProps, 'ref'> &
  Pick<ComponentProps<typeof Pressable>, 'ref'> & { icon: TabIconName; label: string };

function TabButton({ icon, label, isFocused, ...props }: TabButtonProps) {
  const theme = useTheme();
  const active = useAnimatedStyle(() => ({
    opacity: withTiming(isFocused ? 1 : 0, { duration: uiMotion.settle }),
  }));
  const reveal = useAnimatedStyle(() => ({
    maxWidth: withTiming(isFocused ? 96 : 0, { duration: uiMotion.enter }),
    opacity: withTiming(isFocused ? 1 : 0, { duration: uiMotion.settle }),
  }));

  return (
    <MotionPressable {...props} style={styles.button} accessibilityRole="tab"
      accessibilityLabel={label} aria-selected={isFocused} accessibilityState={{ selected: isFocused }}>
      <Animated.View pointerEvents="none" style={[styles.highlight, { backgroundColor: theme.action }, active]} />
      <View>
        <TabIcon name={icon} color={isFocused ? theme.text : uiColors.paper} />
      </View>
      <Animated.View style={[styles.caption, reveal]}>
        <Text numberOfLines={1} adjustsFontSizeToFit maxFontSizeMultiplier={1.3}
          style={[styles.label, { color: theme.text }]}>{label}</Text>
      </Animated.View>
    </MotionPressable>
  );
}

const styles = StyleSheet.create({
  content: {
    width: '100%', maxWidth: MaxContentWidth, alignSelf: 'center',
    paddingHorizontal: screenLayout.horizontal,
    paddingTop: screenLayout.top,
    paddingBottom: screenLayout.bottom,
  },
  slot: { flex: 1, minHeight: 0 },
  bar: {
    width: '100%', maxWidth: 460, alignSelf: 'center', flexDirection: 'row',
    marginTop: uiSpacing.sm, padding: 5, borderWidth: uiSizes.border, backgroundColor: uiColors.ink,
  },
  button: {
    flexDirection: 'row', flexGrow: 1, flexShrink: 1, minWidth: uiSizes.touch, minHeight: uiSizes.touch,
    alignItems: 'center', justifyContent: 'center',
  },
  highlight: {
    ...StyleSheet.absoluteFill, marginHorizontal: 5, transform: [{ skewX: '-11deg' }],
  },
  caption: { overflow: 'hidden', flexShrink: 1 },
  label: {
    ...uiType.label, paddingLeft: uiSpacing.sm, textTransform: 'uppercase',
    fontSize: 13, fontWeight: '900', letterSpacing: 0.3,
  },
});
