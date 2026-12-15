import Svg, { Path } from 'react-native-svg';

const paths = {
  back: 'M21 12H3m8-8-8 8 8 8',
  forward: 'M3 12h18m-8-8 8 8-8 8',
  open: 'M5 19 19 5M6 5h13v13',
  next: 'm9 5 7 7-7 7',
  close: 'M5 5l14 14M5 19 19 5',
};

type Props = { direction: keyof typeof paths; color: string; size?: number };

export function DirectionIcon({ direction, color, size = 22 }: Props) {
  return (
    <Svg aria-hidden={true} width={size} height={size} viewBox="0 0 24 24">
      <Path d={paths[direction]} stroke={color} fill="none" strokeWidth={2.5} strokeLinecap="square" strokeLinejoin="miter" />
    </Svg>
  );
}
