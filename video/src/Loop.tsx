import { AbsoluteFill, Freeze, interpolate, Sequence, useCurrentFrame } from "remotion";
import { chat, panes, publish, review } from "./clips";
import { Scene } from "./Scene";

const firstScene = "Vários agentes, uma janela";

/** Fades back into the first frame, so the landing page loop has no jump. */
const Return = () => {
  const frame = useCurrentFrame();
  return (
    <AbsoluteFill
      style={{ opacity: interpolate(frame, [0, 14], [0, 1], { extrapolateRight: "clamp" }) }}
    >
      <Freeze frame={0}>
        <Scene clips={panes} caption={firstScene} />
      </Freeze>
    </AbsoluteFill>
  );
};

export const Loop = () => (
  <AbsoluteFill>
    <Sequence durationInFrames={150}>
      <Scene clips={panes} caption={firstScene} />
    </Sequence>
    <Sequence from={150} durationInFrames={120} premountFor={30}>
      <Scene clips={chat} caption="Chat ou terminal" />
    </Sequence>
    <Sequence from={270} durationInFrames={180} premountFor={30}>
      <Scene clips={review} caption="Aprove e revise" />
    </Sequence>
    <Sequence from={450} durationInFrames={150} premountFor={30}>
      <Scene clips={publish} caption="Do diff ao push" />
    </Sequence>
    <Sequence from={585} durationInFrames={15} premountFor={30}>
      <Return />
    </Sequence>
  </AbsoluteFill>
);
