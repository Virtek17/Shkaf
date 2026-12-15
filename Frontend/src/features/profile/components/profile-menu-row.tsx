import { StyleSheet, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { uiSizes, uiSpacing } from '@/shared/theme/terem-tokens';
import { useTheme } from '@/shared/theme/use-theme';
import { DirectionIcon } from '@/shared/ui/direction-icon';
import { MotionPressable } from '@/shared/ui/motion-pressable';
import { TeremText } from '@/shared/ui/terem-text';

const icons = {
  details: 'M2 5h20v14H2z M5 16v-1a3 3 0 0 1 6 0v1 M10 10a2 2 0 1 1-4 0 2 2 0 1 1 4 0 M14 10h5m-5 4h3',
  notifications: 'M5 10a7 7 0 0 1 14 0v4l2 3H3l2-3z M9 19a3 3 0 0 0 6 0',
  rentals: 'm3 7 9-5 9 5v10l-9 5-9-5z M3 7l9 5 9-5 M12 12v10 M7.5 4.5l9 5',
  help: 'M3 13v-2a9 9 0 0 1 18 0v5a4 4 0 0 1-4 4h-5 M3 11h4v6H5a2 2 0 0 1-2-2z M21 11h-4v6h4',
  rules: 'M5 2h10l4 4v16H5z M14 2v5h5 M8 11h8m-8 4h8m-8 3h5',
};

type ProfileMenuRowProps = {
  icon: keyof typeof icons;
  title: string;
  onPress: () => void;
  last?: boolean;
};

export function ProfileMenuRow({ title, icon, onPress, last }: ProfileMenuRowProps) {
  const theme = useTheme();
  return (
    <MotionPressable
      accessibilityRole="button"
      accessibilityLabel={title}
      onPress={onPress}
      style={[styles.row, !last && { borderBottomWidth: 1, borderBottomColor: theme.border }]}
    >
      <View style={[styles.icon, { borderRightColor: theme.border, backgroundColor: theme.backgroundElement }]}>
        <Svg aria-hidden width={22} height={22} viewBox="0 0 24 24">
          <Path d={icons[icon]} fill="none" stroke={theme.text} strokeWidth={2} strokeLinecap="square" />
        </Svg>
      </View>
      <TeremText style={styles.title}>{title}</TeremText>
      <DirectionIcon direction="forward" size={20} color={theme.text} />
    </MotionPressable>
  );
}

const styles = StyleSheet.create({
  row: {
    minHeight: uiSizes.touch,
    flexDirection: 'row',
    gap: uiSpacing.md,
    alignItems: 'center',
    paddingRight: uiSpacing.md,
  },
  icon: {
    width: uiSizes.touch, alignSelf: 'stretch', alignItems: 'center', justifyContent: 'center',
    borderRightWidth: 1,
  },
  title: { flex: 1, fontWeight: '700', paddingVertical: uiSpacing.md },
});
