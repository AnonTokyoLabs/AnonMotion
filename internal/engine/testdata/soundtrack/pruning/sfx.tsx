import { audio, Box } from "anonmotion";

export function SfxCue({ sound }: { sound: any }) {
  audio(sound, { volume: 0.8 });
  return <Box />;
}
