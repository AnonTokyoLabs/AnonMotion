import { Composition, Column, Text, useCurrentFrame } from "anonmotion";
import { Player } from "@anonmotion/player";

function MiniScene({ label }: { label: string }) {
  const f = useCurrentFrame();
  return (
    <Column fill align="center" justify="center" bg="#1e293b">
      <Text fontSize={24} bold color="#38bdf8">{label + " #" + f}</Text>
    </Column>
  );
}

function NestedPlayerScene() {
  return (
    <Column fill align="center" justify="center" bg="#020617">
      <Player
        component={MiniScene}
        durationInFrames={30}
        fps={30}
        compositionWidth={320}
        compositionHeight={180}
        width={400}
        height={265}
        inFrame={5}
        outFrame={20}
        loop
        controls
        inputProps={{ label: "PiP" }}
      />
    </Column>
  );
}

export default () => (
  <Composition
    id="nested-player"
    component={NestedPlayerScene}
    width={640}
    height={360}
    fps={30}
    durationInFrames={30}
  />
);
