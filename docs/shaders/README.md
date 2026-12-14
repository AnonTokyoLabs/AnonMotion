# Shaders and effects

AnonMotion runs custom GPU shaders and post-processing effects natively on
Metal, Direct3D 11, OpenGL, and the CPU fallback — with zero WebGL or browser
context.

There are two complementary ways to use GPU shaders:

1. **Built-in GPU effects (`@anonmotion/effects`)**: 77 ready-to-use,
   chainable post-processing effects across Color, Blur & Shadow, Reveal,
   Distort, Stylize, Generate, and Transform. Attach them to any element or
   `<AbsoluteFill>` with `effects={[...]}`. Every effect is compiled lazily on first
   use and cached process-wide.
2. **Custom TypeScript shaders (`@anonmotion/shader`)**: write your own
   fragment shaders, color effects, distortion effects, or multi-sample layer
   effects in TypeScript with `shader`, `shader.color`, `shader.layer`,
   `shader.distort`, and `"use gpu"` helpers. AnonMotion's pure-Go compiler
   compiles them natively to run across Metal, Direct3D 11, OpenGL, and CPU.
   (You can also load raw Kage source strings or `.kage` files via
   `assets.shader` / `assets.shaderFile`.)

## Guides

- [Writing GPU shaders](writing-shaders.md): `shader`, `shader.color`,
  `shader.layer`, `shader.distort`, `"use gpu"` helpers, closure-captured
  uniforms, `comptime(...)`, `Sampler`, `<ShaderFill>`, and cross-GPU
  portability rules.
- [Built-in GPU effects](effects.md): complete catalog of all 77 composable
  effects in `@anonmotion/effects`, chaining order, conditional toggling, and
  custom effect specs.
