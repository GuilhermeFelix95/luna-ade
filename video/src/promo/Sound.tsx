// Music and effects: Mixkit free licenses, see public/audio/ATTRIBUTION.md.
import { Audio } from "@remotion/media";
import { interpolate, Sequence, staticFile } from "remotion";
import { cuts } from "./timeline";

/** [file, frame, volume]. Effects lead their cut by a few frames. */
const effects: [string, number, number][] = [
  ["impact-cine", 0, 0.7],
  ["whoosh-fast", cuts.panes[0] - 6, 0.6],
  ["whoosh-fast", cuts.chat[0] - 5, 0.5],
  ["transition-snap", cuts.approval[0] - 3, 0.5],
  ["click-camera", cuts.review[0] + 10, 0.35],
  ["transition-soft", cuts.review[0] - 5, 0.5],
  ["whoosh-fast", cuts.publish[0] - 5, 0.5],
  ["impact-cine", cuts.outro[0] - 2, 0.8],
];

export const Sound = () => (
  <>
    <Audio
      src={staticFile("audio/house-vibez.mp3")}
      trimBefore={1}
      volume={(f) =>
        interpolate(f, [0, 8, 570, 599], [0, 0.55, 0.55, 0], { extrapolateRight: "clamp" })
      }
    />
    {effects.map(([file, at, volume]) => (
      <Sequence key={`${file}-${at}`} from={at}>
        <Audio src={staticFile(`audio/${file}.mp3`)} volume={volume} />
      </Sequence>
    ))}
  </>
);
