import { Video } from "@remotion/media";
import { Easing, interpolate, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import { type Clip, SOURCE, type View } from "./clips";

export const WINDOW = { width: 1760, height: Math.round((1760 * SOURCE.height) / SOURCE.width) };

const full: View = [SOURCE.width / 2, SOURCE.height / 2, 1];

/** One stretch of a recording, seen through a slowly moving zoom. */
export const Shot = ({ clip, width = WINDOW.width }: { clip: Clip; width?: number }) => {
  const height = (width * SOURCE.height) / SOURCE.width;
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const [from, to] = clip.view ?? [full, full];
  const t = interpolate(frame, [0, clip.frames], [0, 1], {
    extrapolateRight: "clamp",
    easing: Easing.inOut(Easing.ease),
  });
  const [cx, cy, zoom] = from.map((v, i) => v + (to[i] - v) * t);
  const scale = (width / SOURCE.width) * zoom;
  // Never show past the edges of the recording.
  const clamp = (v: number, size: number, box: number) =>
    Math.min(0, Math.max(box - size * scale, v));
  const left = clamp(width / 2 - cx * scale, SOURCE.width, width);
  const top = clamp(height / 2 - cy * scale, SOURCE.height, height);

  return (
    <div
      style={{
        position: "absolute",
        left,
        top,
        width: SOURCE.width,
        height: SOURCE.height,
        scale: String(scale),
        transformOrigin: "0 0",
      }}
    >
      <Video
        src={staticFile(`take${clip.take}.mp4`)}
        trimBefore={Math.round(clip.at * fps)}
        playbackRate={clip.speed ?? 1}
        muted
        style={{ width: "100%", height: "100%" }}
      />
      {clip.masks?.map((m) => (
        <div
          key={`${m.x}-${m.y}`}
          style={{
            position: "absolute",
            left: m.x,
            top: m.y,
            width: m.width,
            height: m.height,
            background: m.color,
          }}
        />
      ))}
    </div>
  );
};
