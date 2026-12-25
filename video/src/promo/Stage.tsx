// Headline over the app window, filmed by a tilting 2.5D camera
// (after video-shotcraft "crane-rise-reveal" and "steep-tilt-glide", Apache-2.0).
import { AbsoluteFill, Sequence, useCurrentFrame, useVideoConfig } from "remotion";
import { type Clip, SOURCE } from "../clips";
import { Shot } from "../Shot";
import { theme } from "../theme";
import { Backdrop } from "./Backdrop";
import { ease, mix } from "./motion";
import { Words } from "./Words";

const WIDTH = 1520;
const HEIGHT = Math.round((WIDTH * SOURCE.height) / SOURCE.width);

/** Degrees and pixels the window starts at, before it settles almost flat. */
export type Pose = { rotateX: number; rotateY: number; x: number; y: number };

const Window = ({ clips, pose }: { clips: Clip[]; pose: Pose }) => {
  const frame = useCurrentFrame();
  const { durationInFrames } = useVideoConfig();
  const enter = ease(frame, 0, 40);
  const drift = frame / durationInFrames;
  const exit = ease(frame, durationInFrames - 6, durationInFrames);
  // A quarter of the tilt stays, and keeps easing out while the shot holds.
  const tilt = (v: number) => mix(v, v * 0.25, enter) * (1 - drift * 0.6);

  let start = 0;
  return (
    <AbsoluteFill style={{ perspective: 2200, opacity: 1 - exit }}>
      <div
        style={{
          position: "absolute",
          left: (1920 - WIDTH) / 2,
          top: 240,
          width: WIDTH,
          height: HEIGHT,
          overflow: "hidden",
          borderRadius: 18,
          border: `1px solid ${theme.accent}55`,
          boxShadow: `0 50px 120px -30px #000c, 0 0 90px -30px ${theme.accent}66`,
          transform: `translate(${pose.x * (1 - enter)}px, ${pose.y * (1 - enter) - exit * 60}px) rotateX(${tilt(pose.rotateX)}deg) rotateY(${tilt(pose.rotateY)}deg) scale(${mix(0.92, 1, enter) + drift * 0.02})`,
        }}
      >
        {clips.map((clip) => {
          const from = start;
          start += clip.frames;
          return (
            <Sequence key={from} from={from} durationInFrames={clip.frames} premountFor={30}>
              <Shot clip={clip} width={WIDTH} />
            </Sequence>
          );
        })}
      </div>
    </AbsoluteFill>
  );
};

export const Stage = ({ title, clips, pose }: { title: string; clips: Clip[]; pose: Pose }) => {
  const frame = useCurrentFrame();
  const { durationInFrames } = useVideoConfig();
  return (
    <AbsoluteFill>
      <Backdrop />
      <Window clips={clips} pose={pose} />
      <div
        style={{
          position: "absolute",
          top: 80,
          width: "100%",
          opacity: 1 - ease(frame, durationInFrames - 6, durationInFrames),
        }}
      >
        <Words text={title} size={84} delay={3} />
      </div>
    </AbsoluteFill>
  );
};
