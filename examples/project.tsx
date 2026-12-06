import { defineProject } from "@anonmotion/core";

import flatVectorComp from "./flat-vector/index";
import lineArtComp from "./line-art/index";
import isometricComp from "./isometric/index";
import soft3DComp from "./3d-render/index";
import celBoilComp from "./cel-boil/index";
import collageComp from "./collage/index";
import liquidComp from "./liquid/index";
import morphComp from "./morph/index";
import bauhausComp from "./bauhaus/index";
import synthwaveComp from "./synthwave/index";
import auroraGlassComp from "./aurora-glass/index";
import hanaziComp from "./hanazi/index";
import paperclipComp from "./paperclip/index";
import pixelComp from "./pixel/index";
import hudComp from "./hud/index";

// Master multi-composition project registry containing all 15 Motion Design Styles.
// Usage:
//   anonmotion list examples/project.tsx
//   anonmotion render -id cel-boil -o out/cel-boil.mp4 examples/project.tsx
//   anonmotion preview -id aurora-glass examples/project.tsx
export default defineProject([
  flatVectorComp,
  lineArtComp,
  isometricComp,
  soft3DComp,
  celBoilComp,
  collageComp,
  liquidComp,
  morphComp,
  bauhausComp,
  synthwaveComp,
  auroraGlassComp,
  hanaziComp,
  paperclipComp,
  pixelComp,
  hudComp,
]);
