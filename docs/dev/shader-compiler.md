# Shader compiler and effects

AnonMotion compiles GPU shaders written in TypeScript directly in pure Go
into MyGo's Kage shader IR (`github.com/egoist/mygo/ui/shader`), which MyGo
translates to Metal (MSL), Direct3D 11 (HLSL / FXC), OpenGL (GLSL), and a
pure-Go CPU evaluator.

## Pipeline (`internal/engine/shader/`)

```text
  TS/TSX source (defineShader / defineShaderFunction)
        │
        ▼
  [1. preprocess.go]  PreprocessTSShaders(filename, src)
        │  Extracts TS type annotations before esbuild strips them;
        │  rewrites calls to defineShaderFunction.__compiled(...)
        │  and defineShader.__compiled(inferredUniforms, ...)
        ▼
  [2. esbuild + moejs]
        │  Runtime executes stdlib/shader.ts, passing function source
        │  (Function.prototype.toString), uniforms, consts, and helpers
        │  to globalThis.__am.compileTSShader(...)
        ▼
  [3. compiler.go]  CompileToKage(Spec)
        │  Lexer (tsTokenize) → recursive-descent parser (tsParser)
        │  → Kage emitter (kageEmitter)
        ▼
  [4. mygo/ui/shader.Compile]  (cached in dynamicEffectCache sync.Map)
        │  Validates & compiles Kage IR for Metal / D3D11 / OpenGL / CPU
```

### Preprocessor (`preprocess.go`)

Because `esbuild` strips TypeScript type annotations during compilation to
ES2022 JavaScript, `PreprocessTSShaders` runs first on both user modules and
embedded `stdlib/*.ts` files:

- Scans JS/TS tokens while skipping comments and string/template literals.
- For `defineShaderFunction((a: Vec2, b: Float): Float => ...)`, captures
  parameter names, Kage types, return type, and optional `const name = ...`
  binding name, rewriting the call to
  `defineShaderFunction.__compiled(name, ret, params, impl)`.
- For `defineShader(...)`, if `uniforms` is omitted and the entry function
  annotates its `uniforms` parameter inline, extracts the inferred uniform
  map into `defineShader.__compiled(inferredUniforms, ...)`.

### Lexer, parser, and Kage emitter (`compiler.go`)

Key lowering rules implemented in `compiler.go`:

- **Entry signatures**:
  - `fragment(pos, u, dst)` → `func Fragment(dst vec4, pos vec2) vec4`
  - `colorEffect(pos, color, u)` → `func ColorEffect(pos vec2, color vec4) vec4`
  - `distortionEffect(pos, u)` → `func DistortionEffect(pos vec2) vec2`
  - `layerEffect(pos, u)` → `func LayerEffect(pos vec2) vec4`
- **Uniform member access**: `u.Time` lowers to top-level `var Time float`
  (with `int`/`uint` uniforms promoted via `float(...)` in float contexts).
- **Expressions & operators**:
  - Ternary `cond ? a : b` desugars into a temporary variable `_tN` + `if`
    statement emitted ahead of the current statement.
  - `a ** b` lowers to `pow(a, b)`.
  - Float `%` / `%=` lowers to `mod(a, b)`.
  - Single-argument `vec2(x)` / `vec3(x)` / `vec4(x)` expands to
    `vecN(x, ..., x)`.
  - `Math.<fn>` and `Math.PI` / `Math.E` lower directly to Kage builtins and
    float constants.
  - Fixed numeric array literals `[a, b, c]` emit as `[N]float{a, b, c}`.
- **Identifier escaping**: `kageSafeIdent` rewrites Go keywords (`range`,
  `type`, `map`, `func`, `len`, etc.) so generated Kage never fails Go/Kage
  parsing.
- **Process-wide caching**: `GetCachedDynamic(kageSrc)` memoizes compiled
  `*mygoshader.Shader` instances by Kage source string in `dynamicEffectCache`
  (`sync.Map`), eliminating per-frame compilation overhead across effects and
  reloads.

## Cross-GPU portability invariants

Every change to `internal/engine/shader/` or `stdlib/effects/*.ts` must stay
valid across **Direct3D 11 FXC**, **Metal MSL**, **OpenGL GLSL**, and **CPU**:

1. **Never combine `discard()` with `backdropSample(pos)`**: FXC/D3D11
   rejects or miscompiles shaders that discard after sampling the backdrop.
   Return `vec4(0.0)` instead when outputting transparent pixels.
2. **Declare scalar uniforms as `float` (`t.float`)**: Avoid `int`/`bool`
   uniforms in built-in effects; pack flags as `0.0` / `1.0` floats for
   consistent uniform buffer layout across backends.
3. **Premultiplied alpha**: `ColorEffect`, `LayerEffect`, and `Fragment`
   operate on premultiplied RGBA. Use `fxUnpremul` / `fxPremul` from
   `stdlib/effects/common.ts` (included via `H_PM`, `H_LPM`, `H_HSV`,
   `H_FBM_PM`).
4. **Avoid Go keywords in shader identifiers**: Even though `kageSafeIdent`
   guards most cases, keep uniform and local variable names clear of Go
   keywords.
5. **Bounded constant loops**: Use compile-time constant upper bounds on
   `for` loops (no uniform-driven loop bounds) so FXC can unroll cleanly.

## Adding a new built-in effect (`stdlib/effects/`)

1. Choose the right category file in `stdlib/effects/`:
   `color.ts`, `blur.ts`, `reveal.ts`, `distort.ts`, `stylize.ts`,
   `generate.ts`, or `transform.ts`.
2. Define the effect with `defineEffect(name, shaderDef, toUniforms, maxOffset?)`
   from `stdlib/effects/common.ts`. `defineEffect` compiles `defineShader(...)`
   lazily on the first enabled call and caches the Kage string.
3. Set `maxOffset` whenever a `distortionEffect` or `layerEffect` reads
   pixels outside the element's bounds (e.g., blur radius, shadow offset,
   glow spread, glitch displacement).
4. Re-export it from `stdlib/effects.ts` (already wildcard-exported per
   category) and add its TypeScript signature to
   [`types/anonmotion.d.ts`](../../types/anonmotion.d.ts) under
   `declare module "@anonmotion/effects"`.
5. Update [`docs/shaders/effects.md`](../shaders/effects.md) and add a
   coverage test in `internal/engine/effects_test.go` +
   `internal/engine/testdata/effects/all_77.tsx`.
6. Verify with `CGO_ENABLED=0 go test -v -run TestEffects ./internal/engine/...`.
