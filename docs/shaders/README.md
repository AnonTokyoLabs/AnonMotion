# Shaders and effects

AnonMotion runs custom GPU shaders and post-processing effects natively on
Metal, Direct3D 11, OpenGL, and the CPU fallback — with zero WebGL or browser
context.

There are two complementary ways to use GPU shaders:

1. **Built-in GPU effects (`@anonmotion/effects`)**: 77 ready-to-use,
   chainable post-processing effects across Color, Blur & Shadow, Reveal,
   Distort, Stylize, Generate, and Transform. Attach them to any element or
   `<Layer>` with `effects={[...]}`. Every effect is compiled lazily on first
   use and cached process-wide.
2. **Custom TypeScript shaders (`@anonmotion/shader`)**: write your own
   fragment shaders, color effects, distortion effects, or multi-sample layer
   effects in strictly typed TypeScript with `defineShader` and
   `defineShaderFunction`. AnonMotion's pure-Go compiler translates them into
   portable Kage shader IR for all GPU backends. (You can also load raw Kage
   source strings or `.kage` files via `assets.shader` / `assets.shaderFile`.)

## Guides

- [Writing GPU shaders](writing-shaders.md): `defineShader`,
  `defineShaderFunction`, uniform types (`t.*`), entry points (`fragment`,
  `colorEffect`, `distortionEffect`, `layerEffect`), built-in math and
  sampling functions, `<ShaderFill>`, and cross-GPU portability rules.
- [Built-in GPU effects](effects.md): complete catalog of all 77 composable
  effects in `@anonmotion/effects`, chaining order, conditional toggling, and
  custom effect specs.
