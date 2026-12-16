import { ActivityIndicator, Keyboard, StyleSheet, View } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';
import { uiColors, uiSizes, uiSpacing } from '@/shared/theme/terem-tokens';
import { useTheme } from '@/shared/theme/use-theme';
import { DirectionIcon } from './direction-icon';
import { MotionPressable } from './motion-pressable';
import { TeremInput } from './terem-input';

type SearchFieldProps = {
  value: string;
  onChangeText: (text: string) => void;
  placeholder: string;
  loading: boolean;
  onRefresh: () => void;
  autoFocus?: boolean;
  onSubmit?: () => void;
};

export function SearchIcon({ color }: { color: string }) {
  return (
    <Svg aria-hidden={true} width={21} height={21} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={2}>
      <Circle cx={10} cy={10} r={7} />
      <Path d="m15 15 6 6" strokeLinecap="round" />
    </Svg>
  );
}

export function RefreshButton({ loading, onRefresh }: Pick<SearchFieldProps, 'loading' | 'onRefresh'>) {
  const theme = useTheme();
  return <MotionPressable accessibilityRole="button" accessibilityLabel="Обновить"
    accessibilityState={{ busy: loading, disabled: loading }} disabled={loading}
    onPress={onRefresh} style={styles.action}>
    {loading ? <ActivityIndicator color={uiColors.orange} size="small" /> :
      <Svg width={22} height={22} viewBox="0 0 24 24">
        <Path d="M20 4v6h-6m6 0a8.2 8.2 0 1 0-1.4 7" fill="none" stroke={theme.textSecondary}
          strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
      </Svg>}
  </MotionPressable>;
}

export function SearchField({ value, onChangeText, placeholder, loading, onRefresh, autoFocus, onSubmit }: SearchFieldProps) {
  const theme = useTheme();
  return <TeremInput
    value={value}
    onChangeText={onChangeText}
    placeholder={placeholder}
    accessibilityRole="search"
    maxLength={100}
    returnKeyType="search"
    autoFocus={autoFocus}
    onSubmitEditing={() => { Keyboard.dismiss(); onSubmit?.(); }}
    leading={<View style={styles.icon}><SearchIcon color={theme.textSecondary} /></View>}
    trailing={value ? <MotionPressable accessibilityRole="button" accessibilityLabel="Очистить поиск"
      style={styles.action} onPress={() => onChangeText('')}>
      <DirectionIcon direction="close" size={20} color={theme.text} />
    </MotionPressable> : <RefreshButton loading={loading} onRefresh={onRefresh} />}
  />;
}

const styles = StyleSheet.create({
  icon: { paddingLeft: uiSpacing.md },
  action: { width: uiSizes.touch, height: uiSizes.touch, justifyContent: 'center', alignItems: 'center' },
});
