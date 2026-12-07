import Svg, { Path } from "react-native-svg";
import { useUnistyles } from "react-native-unistyles";

interface LunaLogoProps {
  size?: number;
  color?: string;
}

export const LUNA_LOGO_PATH = "M452 44C277 44 131 175 117 350C102 525 233 656 408 656C525 656 627 598 685 496C642 540 569 569 496 569C335 569 219 452 219 306C219 190 277 102 365 58C394 44 423 44 452 44Z";

export function LunaLogo({ size = 64, color }: LunaLogoProps) {
  const { theme } = useUnistyles();
  const fill = color ?? theme.colors.foreground;

  return (
    <Svg width={size} height={size} viewBox="0 0 700 700" fill="none">
      <Path
        d={LUNA_LOGO_PATH}
        fill={fill}
      />
    </Svg>
  );
}
