import { AbsoluteFill, Easing, interpolate, Sequence, useCurrentFrame } from "remotion";
import type { Clip } from "./clips";
import { Shot, WINDOW } from "./Shot";
import { theme } from "./theme";

const Caption = ({ text }: { text: string }) => {
  const frame = useCurrentFrame();
  const enter = interpolate(frame, [0, 12], [0, 1], {
    extrapolateRight: "clamp",
    easing: Easing.out(Easing.cubic),
  });
  return (
    <div
      style={{
        position: "absolute",
        bottom: 34,
        width: "100%",
        textAlign: "center",
        opacity: enter,
        translate: `0 ${(1 - enter) * 16}px`,
      }}
    >
      <span
        style={{
          background: theme.accent,
          color: theme.onAccent,
          font: `600 40px ${theme.font}`,
          padding: "12px 36px",
          borderRadius: 999,
        }}
      >
        {text}
      </span>
    </div>
  );
};

/** A window playing clips one after the other, with one caption under it. */
export const Scene = ({ clips, caption }: { clips: Clip[]; caption: string }) => {
  let start = 0;
  return (
    <AbsoluteFill style={{ background: theme.canvas }}>
      <div
        style={{
          position: "absolute",
          left: (1920 - WINDOW.width) / 2,
          top: 40,
          width: WINDOW.width,
          height: WINDOW.height,
          overflow: "hidden",
          borderRadius: 18,
          border: `1px solid ${theme.surface}`,
          boxShadow: "0 30px 70px -20px #000a",
        }}
      >
        {clips.map((clip) => {
          const from = start;
          start += clip.frames;
          return (
            <Sequence
              key={from}
              from={from}
              durationInFrames={clip.frames}

              premountFor={30}
            >
              <Shot clip={clip} />
            </Sequence>
          );
        })}
      </div>
      <Caption text={caption} />
    </AbsoluteFill>
  );
};
