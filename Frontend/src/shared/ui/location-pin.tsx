import Svg, { Path } from 'react-native-svg';
import { uiColors } from '@/shared/theme/terem-tokens';

export function LocationPin({ size = 20, color = uiColors.orange }: { size?: number; color?: string }) {
  return (
    <Svg aria-hidden={true} width={size} height={size} viewBox="0 0 24 24">
      <Path fill={color} fillRule="evenodd"
        d="M12 1a8 8 0 0 0-8 8c0 5.5 8 14 8 14s8-8.5 8-14a8 8 0 0 0-8-8Zm0 11a3 3 0 1 1 0-6 3 3 0 0 1 0 6Z" />
    </Svg>
  );
}
