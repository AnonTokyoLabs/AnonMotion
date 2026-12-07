import { Composition, Box } from "anonmotion";

let leaked: any = null;

const Main = () => {
  if (leaked) {
    leaked.animateTo("x", 10);
  }
  return <Box width={40} height={40} motion={(el) => { leaked = el; }} />;
};

export default () => (
  <Composition
    id="stale"
    component={Main}
    width={160}
    height={90}
    fps={30}
    durationInFrames={2}
  />
);
