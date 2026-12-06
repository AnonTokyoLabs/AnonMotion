import { audio } from "@anonmotion/core";
import { Box } from "@anonmotion/ui";

export function SfxCue({ sound }: { sound: any }) {
  audio(sound, { volume: 0.8 });
  return <Box />;
}
