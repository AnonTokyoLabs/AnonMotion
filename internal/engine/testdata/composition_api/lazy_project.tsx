import { Composition } from "anonmotion";

export default () => (
  <>
    <Composition
      id="lazy-broken"
      lazyComponent={() => import("./lazy_broken")}
      width={160}
      height={90}
      fps={30}
      durationInFrames={10}
    />
    <Composition
      id="lazy-good"
      lazyComponent={() => import("./lazy_good")}
      width={200}
      height={100}
      fps={30}
      durationInFrames={15}
      defaultProps={{ accent: "teal" }}
    />
  </>
);
