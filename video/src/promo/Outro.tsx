// Lockup: the mark shrinks, makes room, the wordmark slides in; adapted from
// video-shotcraft "logo-shrink-wordmark-lockup" (Apache-2.0).
import { AbsoluteFill, Img, staticFile, useCurrentFrame } from "remotion";
import { theme } from "../theme";
import { Backdrop } from "./Backdrop";
import { Glyphs } from "./Intro";
import { ease, mix } from "./motion";

const MARK = 230;
/** Half of gap plus wordmark width: how far the mark moves to centre the lockup. */
const SHIFT = 215;

export const Outro = () => {
  const frame = useCurrentFrame();
  const shrink = ease(frame, 0, 20);
  const move = ease(frame, 14, 30);
  const tag = ease(frame, 30, 44);
  const link = ease(frame, 36, 50);
  return (
    <AbsoluteFill>
      <Backdrop />
      <div style={{ position: "absolute", left: 960 - MARK / 2, top: 220 }}>
        <Img
          src={staticFile("pantera.svg")}
          style={{
            width: MARK,
            height: MARK,
            translate: `${-SHIFT * move}px 0px`,
            scale: String(mix(4, 1, shrink)),
          }}
        />
      </div>
      <div style={{ position: "absolute", left: 960 - SHIFT + MARK / 2 + 36, top: 250 }}>
        <Glyphs text="Luna" size={180} delay={20} />
      </div>
      <div
        style={{
          position: "absolute",
          top: 560,
          width: "100%",
          textAlign: "center",
          font: `600 60px ${theme.font}`,
          color: theme.text,
          opacity: tag,
          translate: `0px ${(1 - tag) * 24}px`,
        }}
      >
        Open source · Apache 2.0 · Linux
      </div>
      <div
        style={{
          position: "absolute",
          top: 700,
          width: "100%",
          display: "flex",
          justifyContent: "center",
          opacity: link,
          translate: `0px ${(1 - link) * 24}px`,
        }}
      >
        <span
          style={{
            font: `700 52px ${theme.font}`,
            background: theme.accent,
            color: theme.onAccent,
            borderRadius: 999,
            padding: "22px 56px",
          }}
        >
          github.com/GuilhermeFelix95/luna-ade
        </span>
      </div>
    </AbsoluteFill>
  );
};
