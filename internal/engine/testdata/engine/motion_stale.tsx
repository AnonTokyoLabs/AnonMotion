import { defineComposition, Box } from "anonmotion";

let leaked: any = null;

export default defineComposition({
  id: "stale",
  width: 160,
  height: 90,
  fps: 30,
  durationInFrames: 2,
  render() {
    if (leaked) {
      leaked.animateTo("x", 10);
    }
    return <Box width={40} height={40} motion={(el) => { leaked = el; }} />;
  },
});
