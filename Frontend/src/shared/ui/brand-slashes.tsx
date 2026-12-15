import Svg, { Path } from 'react-native-svg';
import { uiColors } from '@/shared/theme/terem-tokens';

export function BrandSlashes({ height = 22, color = uiColors.orange }: { height?: number; color?: string }) {
  return (
    <Svg aria-hidden width={height * 2} height={height} viewBox="0 0 48 24" fill={color}>
      <Path d="M0 24 11 0h6L6 24ZM10 24 21 0h8L18 24ZM22 24 33 0h15L37 24Z" />
    </Svg>
  );
}
