import Svg, { Path } from "react-native-svg";

/** The web app's mark (src/app/icon.svg) without its tile: a sheet with a folded corner and a red margin. */
export function Logo({ size = 24, sheet = "#f4f4f2", ink = "#1f2124", fold = "#aeb1b5", margin = "#c8453d" }: { size?: number; sheet?: string; ink?: string; fold?: string; margin?: string }) {
  return (
    <Svg width={size * (39 / 46)} height={size} viewBox="12 9 39 46">
      <Path d="M18 11h22l9 9v29a4 4 0 0 1-4 4H18a4 4 0 0 1-4-4V15a4 4 0 0 1 4-4Z" fill={sheet} />
      <Path d="M40 11v7a2 2 0 0 0 2 2h7Z" fill={fold} />
      <Path d="M23 12v40" stroke={margin} strokeWidth={2} />
      <Path d="M29 28h12M29 36h12M29 44h8" fill="none" stroke={ink} strokeWidth={3} strokeLinecap="round" />
    </Svg>
  );
}
