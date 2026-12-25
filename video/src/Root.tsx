import { Composition } from "remotion";
import { Apresentacao } from "./Apresentacao";
import { Loop } from "./Loop";

export const Root = () => (
  <>
    <Composition
      id="Loop"
      component={Loop}
      durationInFrames={600}
      fps={30}
      width={1920}
      height={1080}
    />
    <Composition
      id="Apresentacao"
      component={Apresentacao}
      durationInFrames={600}
      fps={30}
      width={1920}
      height={1080}
    />
  </>
);
