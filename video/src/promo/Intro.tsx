// Mark, then glyph-by-glyph wordmark: adapted from video-shotcraft "brand-ink-open" (Apache-2.0).
import { AbsoluteFill, Img, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import { theme } from "../theme";
import { Backdrop } from "./Backdrop";
import { ease, mix } from "./motion";
import { Words } from "./Words";

export const Glyphs = ({ text, size, delay }: { text: string; size: number; delay: number }) => {
  const frame = useCurrentFrame();
  return (
    <div
      style={{
        display: "flex",
        font: `800 ${size}px/1 ${theme.font}`,
        letterSpacing: "-0.04em",
        color: theme.text,
      }}
    >
      {[...text].map((glyph, i) => {
        const t = ease(frame, delay + i * 3, delay + i * 3 + 16);
        return (
          <span
            key={`${glyph}-${i}`}
            style={{
              display: "inline-block",
              opacity: t,
              scale: String(1.6 - 0.6 * t),
              filter: `blur(${(1 - t) * 10}px)`,
            }}
          >
            {glyph}
          </span>
        );
      })}
    </div>
  );
};

export const Intro = () => {
  const frame = useCurrentFrame();
  const { durationInFrames } = useVideoConfig();
  const mark = ease(frame, 0, 22);
  const exit = ease(frame, durationInFrames - 7, durationInFrames);
  return (
    <AbsoluteFill>
      <Backdrop />
      <AbsoluteFill
        style={{
          alignItems: "center",
          justifyContent: "center",
          gap: 30,
          opacity: 1 - exit,
          scale: String(1 + exit * 0.12 + (frame / durationInFrames) * 0.03),
        }}
      >
        <Img
          src={staticFile("pantera.svg")}
          style={{ width: 260, height: 260, opacity: mark, scale: String(mix(1.7, 1, mark)) }}
        />
        <Glyphs text="Luna" size={220} delay={8} />
        <Words text="Vários agentes. *Uma* janela." size={64} delay={28} />
      </AbsoluteFill>
    </AbsoluteFill>
  );
};
