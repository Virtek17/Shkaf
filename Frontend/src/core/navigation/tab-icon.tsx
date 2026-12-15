import Svg, { Circle, Path, Rect } from 'react-native-svg';

export type TabIconName = 'points' | 'catalog' | 'rentals' | 'profile';

function Glyph({ name }: { name: TabIconName }) {
  switch (name) {
    case 'points':
      return (
        <>
          <Path d="M19.5 9.7c0 5.2-5.3 10-7 11.4a.8.8 0 0 1-1 0c-1.7-1.4-7-6.2-7-11.4a7.5 7.5 0 1 1 15 0Z" />
          <Circle cx={12} cy={9.7} r={2.6} />
        </>
      );
    case 'catalog':
      return (
        <>
          <Rect x={2.5} y={2.5} width={7.5} height={7.5} />
          <Rect x={14} y={2.5} width={7.5} height={7.5} />
          <Rect x={2.5} y={14} width={7.5} height={7.5} />
          <Rect x={14} y={14} width={7.5} height={7.5} />
        </>
      );
    case 'rentals':
      return (
        <>
          <Path d="M9 19H2V6h19v3M8 6V2.5h7V6M2 11h8" />
          <Circle cx={17} cy={17} r={5} />
          <Path d="M17 14.5V17l1.6 1" />
        </>
      );
    case 'profile':
      return (
        <>
          <Circle cx={12} cy={7.1} r={4.5} />
          <Path d="M3.5 20.5c0-3.4 3.8-6 8.5-6s8.5 2.6 8.5 6" />
        </>
      );
  }
}

export function TabIcon({ name, color }: { name: TabIconName; color: string }) {
  return (
    <Svg aria-hidden width={24} height={24} viewBox="0 0 24 24" fill="none"
      stroke={color} strokeWidth={2.2} strokeLinecap="square" strokeLinejoin="miter">
      <Glyph name={name} />
    </Svg>
  );
}
