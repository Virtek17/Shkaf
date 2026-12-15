import Svg, { Path } from 'react-native-svg';
import { uiColors } from '@/shared/theme/terem-tokens';

// The slant and arrow are part of the wordmark, independent of system fonts.
export function BeriLogo({ color, width }: { color: string; width: number }) {
  return (
    <Svg width={width} height={width / 4} viewBox="0 0 240 60" accessibilityLabel="Бери">
      <Path fill={color} fillRule="evenodd" d="M22 1H76L62 15H35L33 21H57L65 30L57 51L45 59H1ZM26 40L23 47H38L41 40Z" />
      <Path fill={uiColors.orange} d="M12 28H43L45 21L56 34L38 47L40 38H8Z" />
      <Path fill={color} d="M79 1H126L121 15H94L92 21H117L112 36H87L84 44H111L106 59H58Z" />
      <Path fill={color} fillRule="evenodd" d="M130 1H173L180 9L171 33L159 42H136L130 59H109ZM146 15L141 28H153L158 15Z" />
      <Path fill={color} d="M187 1H207L198 24L220 1H239L218 59H198L207 35L184 59H166Z" />
    </Svg>
  );
}
