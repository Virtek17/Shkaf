import { type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Circle, G, Path } from 'react-native-svg';
import { uiColors, uiSpacing } from '@/shared/theme/terem-tokens';
import { useTheme } from '@/shared/theme/use-theme';
import { TeremText } from '@/shared/ui/terem-text';

const copy = {
  guest: {
    title: 'Войдите в аккаунт',
    description: 'Здесь вы сможете следить за бронированиями и смотреть историю аренды.',
  },
  active: {
    title: 'Нет активных аренд',
    description: 'Когда вы забронируете вещь, она появится здесь.',
  },
  history: {
    title: 'История пуста',
    description: 'Здесь появятся завершённые аренды и отменённые бронирования.',
  },
};

type Props = {
  mode: keyof typeof copy;
  children?: ReactNode;
};

export function RentalEmptyState({ mode, children }: Props) {
  const theme = useTheme();
  const { title, description } = copy[mode];
  return (
    <View style={styles.empty}>
      <View style={styles.art} pointerEvents="none">
        <RentalCase />
      </View>
      <View style={styles.message}>
        <TeremText variant="cardTitle" style={styles.title}>{title}</TeremText>
        <TeremText style={[styles.description, { color: theme.textSecondary }]}>
          {description}
        </TeremText>
      </View>
      {children}
    </View>
  );
}

function RentalCase() {
  const theme = useTheme();
  return (
    <Svg aria-hidden={true} width="100%" height="100%" viewBox="0 0 256 184">
      <Path fill={theme.backgroundSelected} d="M12 142l63-29 163 27-69 36Z" />
      <G stroke={theme.text} strokeWidth={2.5} strokeLinejoin="round">
        <Path fill={theme.background} d="M34 57l46-25 122 22v82l-46 25-122-22Z" />
        <Path fill={theme.backgroundElement} d="M34 57l46-25 122 22-46 25Z" />
        <Path fill={uiColors.orange} d="M156 79l46-25v82l-46 25Z" />
        <Path fill="none" d="M34 82l122 22 46-25M45 94l99 18v36l-99-18Z" />
        <Path fill={theme.background} d="M80 49V28l9-8 60 11v32l-11-2V40l-47-9v20Z" />
        <Path fill={theme.text} d="M80 49V28l9-8v31ZM149 63V31l7-4v31Z" />
        <Path fill={uiColors.orange} d="M89 20l7-4 60 11-7 4Z" />
        <Path fill={uiColors.orange} d="M49 75l15 3v18l-15-3ZM126 89l15 3v18l-15-3Z" />
      </G>
      <Path fill={theme.text} d="M55 120l7-13 9 2-7 13Zm15 3 7-13 9 2-7 13Zm15 3 7-13 9 2-7 13Z" />
      <Circle cx={186} cy={125} r={39} fill={theme.text} />
      <Circle cx={189} cy={121} r={38} fill={theme.background} stroke={theme.text} strokeWidth={3} />
      <Path stroke={theme.text} strokeWidth={3} d="M189 90v6m0 50v6m-31-31h6m50 0h6" />
      <Path fill="none" stroke={theme.text} strokeWidth={4} d="M189 101v20l16 9" />
      <Circle cx={189} cy={121} r={5} fill={uiColors.orange} />
    </Svg>
  );
}

const styles = StyleSheet.create({
  empty: {
    flexGrow: 1,
    width: '100%',
    maxWidth: 400,
    alignSelf: 'center',
    justifyContent: 'center',
    paddingVertical: uiSpacing.xl,
    gap: uiSpacing.xl,
  },
  art: { alignSelf: 'center', width: '72%', maxWidth: 240, aspectRatio: 256 / 184 },
  message: { alignItems: 'center', gap: uiSpacing.sm },
  title: { fontSize: 18, lineHeight: 24, textTransform: 'uppercase', textAlign: 'center' },
  description: { textAlign: 'center', maxWidth: 304 },
});
