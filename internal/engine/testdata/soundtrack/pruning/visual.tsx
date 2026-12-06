import { Box } from "@anonmotion/ui";

export function HeavyVisual({ label }: { label: string }) {
  throw new Error("HeavyVisual must be pruned during audio-only pass: " + label);
}

export function VisualWrapper({ children }: { children?: any }) {
  return <Box fill>{children}</Box>;
}
