import { AbsoluteFill } from "remotion";
import { theme } from "../theme";

/** Product canvas with one soft accent light from above. */
export const Backdrop = () => (
  <AbsoluteFill
    style={{
      background: `radial-gradient(1300px 800px at 50% -10%, ${theme.accent}2e, transparent 70%), ${theme.canvas}`,
    }}
  />
);
