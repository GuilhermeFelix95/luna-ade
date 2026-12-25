// One-line title card with accent underline, after video-shotcraft "paper-title-card" (Apache-2.0).
import { AbsoluteFill, useCurrentFrame } from "remotion";
import { theme } from "../theme";
import { Backdrop } from "./Backdrop";
import { ease } from "./motion";
import { Words } from "./Words";

export const Statement = () => {
  const frame = useCurrentFrame();
  return (
    <AbsoluteFill>
      <Backdrop />
      <AbsoluteFill style={{ alignItems: "center", justifyContent: "center", gap: 44 }}>
        <Words text="Nada muda sem o seu *ok.*" size={120} />
        <div
          style={{
            width: 320,
            height: 10,
            borderRadius: 5,
            background: theme.accent,
            scale: `${ease(frame, 14, 32)} 1`,
          }}
        />
      </AbsoluteFill>
    </AbsoluteFill>
  );
};
