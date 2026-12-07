import { Folder } from "@anonmotion/core";
import FlatVector from "./flat-vector/index";
import LineArt from "./line-art/index";
import Isometric from "./isometric/index";
import Soft3D from "./3d-render/index";
import CelBoil from "./cel-boil/index";
import Collage from "./collage/index";
import Liquid from "./liquid/index";
import Morph from "./morph/index";
import Bauhaus from "./bauhaus/index";
import Synthwave from "./synthwave/index";
import AuroraGlass from "./aurora-glass/index";
import Hanazi from "./hanazi/index";
import Paperclip from "./paperclip/index";
import Pixel from "./pixel/index";
import Hud from "./hud/index";

// Master multi-composition project registry containing all 15 Motion Design Styles.
// Usage:
//   anonmotion list examples/project.tsx
//   anonmotion render -id cel-boil -o out/cel-boil.mp4 examples/project.tsx
//   anonmotion preview -id aurora-glass examples/project.tsx
export default () => (
  <>
    <Folder name="Vector & Illustration">
      <FlatVector />
      <LineArt />
      <CelBoil />
      <Bauhaus />
      <Paperclip />
    </Folder>
    <Folder name="3D & Tactile">
      <Isometric />
      <Soft3D />
      <Collage />
      <Liquid />
      <Morph />
    </Folder>
    <Folder name="Shader & Retro">
      <Synthwave />
      <AuroraGlass />
      <Pixel />
      <Hud />
    </Folder>
    <Folder name="Vertical & Vlog">
      <Hanazi />
    </Folder>
  </>
);
