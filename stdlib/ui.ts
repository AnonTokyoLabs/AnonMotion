// Native MyGo UI, Vector, Canvas, PixelCanvas, Video, Audio, Gif, and GPU ShaderFill primitives.
import { useFrame, audio, Audio } from "./core";
import { Gif, AnimatedImage } from "./gif";
import { jsx } from "./jsx-runtime";

export { Audio, Gif, AnimatedImage };
export const
  Column = "Column", Row = "Row", Box = "Box", Text = "Text", Spacer = "Spacer",
  Image = "Image", Img = "Image", Path = "Path", Canvas = "Canvas", PixelCanvas = "PixelCanvas",
  ShaderFill = "ShaderFill", Switch = "Switch", Slider = "Slider", Progress = "Progress",
  Badge = "Badge", Button = "Button", PrimaryButton = "PrimaryButton";

export function Video(props: any) {
  const f = useFrame();
  if (props?.src?.audio && !props.muted) {
    audio(props.src.audio, {
      volume: props.volume, trimBefore: props.trimBefore, trimAfter: props.trimAfter,
      startFrom: props.startFrom, endAt: props.endAt, playbackRate: props.playbackRate, loop: props.loop,
      bus: props.bus, duck: props.duck,
    });
  }
  return jsx("__Video", Object.assign({}, props, { frame: props?.frame !== undefined ? props.frame : f.index }), props?.key ?? null);
}
