// Word-by-word letterpress, adapted from video-shotcraft "paper-title-card" (Apache-2.0).
import { useCurrentFrame } from "remotion";
import { theme } from "../theme";
import { ease } from "./motion";

/** `text` with *one* accented word between asterisks. */
export const Words = ({
  text,
  size,
  delay = 0,
}: {
  text: string;
  size: number;
  delay?: number;
}) => {
  const frame = useCurrentFrame();
  return (
    <div
      style={{
        display: "flex",
        justifyContent: "center",
        columnGap: "0.26em",
        font: `700 ${size}px/1.1 ${theme.font}`,
        letterSpacing: "-0.025em",
        color: theme.text,
        whiteSpace: "nowrap",
      }}
    >
      {text.split(" ").map((word, i) => {
        const t = ease(frame, delay + i * 3, delay + i * 3 + 14);
        return (
          <span
            key={`${word}-${i}`}
            style={{
              display: "inline-block",
              opacity: t,
              scale: String(1.28 - 0.28 * t),
              filter: `blur(${(1 - t) * 8}px)`,
              color: word.includes("*") ? theme.accent : undefined,
            }}
          >
            {word.replaceAll("*", "")}
          </span>
        );
      })}
    </div>
  );
};
