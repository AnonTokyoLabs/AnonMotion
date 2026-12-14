declare module "@anonmotion/player" {
  import type { BaseElementProps } from "anonmotion";

  export interface PlayerProps<P extends Record<string, any> = Record<string, any>> extends BaseElementProps {
    component: (props: P) => any; durationInFrames: number; fps: number; compositionWidth: number; compositionHeight: number;
    inputProps?: P; initialFrame?: number; inFrame?: number | null; outFrame?: number | null; loop?: boolean; controls?: boolean; playbackRate?: number;
  }
  export function Player<P extends Record<string, any> = Record<string, any>>(props: PlayerProps<P>): any;
}
