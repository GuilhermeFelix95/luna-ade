import { AbsoluteFill, Sequence } from "remotion";
import { chat, panes, publish, review } from "./promo/clips";
import { Intro } from "./promo/Intro";
import { Outro } from "./promo/Outro";
import { Sound } from "./promo/Sound";
import { Stage } from "./promo/Stage";
import { Statement } from "./promo/Statement";
import { cuts, span } from "./promo/timeline";

export const Apresentacao = () => (
  <AbsoluteFill>
    <Sound />
    <Sequence {...span(cuts.intro)}>
      <Intro />
    </Sequence>
    <Sequence {...span(cuts.panes)} premountFor={30}>
      <Stage
        title="Agentes em *paralelo*"
        clips={panes}
        pose={{ rotateX: 34, rotateY: 0, x: 0, y: 380 }}
      />
    </Sequence>
    <Sequence {...span(cuts.chat)} premountFor={30}>
      <Stage
        title="Chat *ou* terminal"
        clips={chat}
        pose={{ rotateX: 6, rotateY: 30, x: 420, y: 0 }}
      />
    </Sequence>
    <Sequence {...span(cuts.approval)}>
      <Statement />
    </Sequence>
    <Sequence {...span(cuts.review)} premountFor={30}>
      <Stage
        title="Aprove e *revise* o diff"
        clips={review}
        pose={{ rotateX: 8, rotateY: -30, x: -420, y: 0 }}
      />
    </Sequence>
    <Sequence {...span(cuts.publish)} premountFor={30}>
      <Stage
        title="Commit e *push* sem sair da janela"
        clips={publish}
        pose={{ rotateX: 30, rotateY: 0, x: 0, y: 300 }}
      />
    </Sequence>
    <Sequence {...span(cuts.outro)}>
      <Outro />
    </Sequence>
  </AbsoluteFill>
);
