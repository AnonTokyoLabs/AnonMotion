# Shader compiler and effects

AnonMotion compiles GPU shaders written in TypeScript directly in pure Go
(`CGO_ENABLED=0`) into MyGo's Kage shader IR (`github.com/egoist/mygo/ui/shader`),
which MyGo translates to Metal (MSL), Direct3D 11 (HLSL / FXC), OpenGL (GLSL),
and a pure-Go CPU evaluator.

## Package layout & pipeline (`internal/engine/shader/`)

Modeled after Go's `cmd/compile/internal/*` and `golang.org/x/tools/go/ssa`, the
compiler is split into a strict acyclic DAG of small, single-responsibility packages:

- `shader/types`: static GPU type system, sampler slots, swizzles, spans (0 internal deps)
- `shader/capture`: `moejs/syntax` JS rewriter (`TransformJS`), immutable `Func` registry, runtime capture model (`ExtVal`, `CacheKey`, `ResolvePath`)
- `shader/ir`: typed IR nodes, lexical-scope-aware `Visit`/`Clone`, portability `Validate`, and IR effect `Fuse`
- `shader/build`: AST → IR lowering (`builder.go`, `stmt.go`, `expr.go`, table-driven `builtins.go`) & helper monomorphization
- `shader/kagegen`: `ir.Module` → Kage emitter (`Emit`) and compiled `*mygoshader.Shader` cache (`Compile`)
- `shader` (`driver.go`): thin top-level driver facade & template/IR/fused caches

```text
  TS/TSX source (`shader` / `shader.color` / `shader.layer` / `shader.distort` + `"use gpu"` helpers)
        │
        ▼
  [1. esbuild]  esbuildTransform(filename, src)
        │  Strips all TypeScript types, generics, `as` casts, and JSX -> clean ES2022 JS
        ▼
  [2. shader/capture]  capture.TransformJS(filename, jsCode)
        │  Parses ES2022 JS via moejs/syntax's parser & scope resolver:
        │  - Registers immutable capture.Func descriptors (holding moejs/syntax AST directly)
        │  - Rewrites `"use gpu"` functions -> `__gpu(fn, { id, name, ext: () => ({...}) })`
        │  - Rewrites `shader[.<kind>](fn)` -> `shader[.<kind>].__ast({ id, name, ext: () => ({...}) })`
        ▼
  [3. Go native bridge]  stdlib/shader.ts -> globalThis.__am.buildShader(...)   (shaders_bridge.go)
        │  Evaluates `ext()` directly in Go via `moejs/engine.Value` (zero JS serialization),
        │  deduplicates shared `*engine.Object` captures by pointer identity
        ▼
  [4. shader/build + shader/ir]  build.Build -> ir.Validate
        │  - Lowers moejs/syntax AST directly to typed `ir.Module` with strict type & swizzle checks
        │  - Auto-lifts closure vars -> exported Kage uniforms (`var U_<name> <type>`)
        │  - Auto-slots captured `ImageHandle`s -> `image0..image3`
        │  - Monomorphizes `"use gpu"` helpers (including `Sampler` params)
        │  - Validates cross-GPU portability (no `discard()` + backdrop; const `for` bounds)
        ▼
  [5. shader/ir.Fuse + shader/kagegen]  ir.Fuse -> kagegen.Emit -> kagegen.Compile
        │  - Fuses chained effects directly in IR (deduplicating shared helpers like `fxUnpremul`)
        │  - Emits Kage source and caches `*mygoshader.Shader`
```

## Cross-GPU portability invariants

Every change to `internal/engine/shader/` or `stdlib/effects/*.ts` must stay
valid across **Direct3D 11 FXC**, **Metal MSL**, **OpenGL GLSL**, and **CPU**:

1. **Never combine `discard()` with `backdrop` sampling**: FXC/D3D11 rejects or
   miscompiles shaders that discard after sampling the backdrop. Enforced
   statically by `ir.Validate` in `ir/passes.go`. Return `vec4(0.0)` instead.
2. **Declare scalar uniforms as `float`**: Boolean closure captures are
   automatically packed as `0.0` / `1.0` float uniforms (`U_flag > 0.5`) for
   consistent uniform layout across backends.
3. **Premultiplied alpha**: `Fragment`, `ColorEffect`, and `LayerEffect`
   operate on premultiplied RGBA. Use `fxUnpremul` / `fxPremul` from
   `stdlib/effects/common.ts` (automatically traced — no manual `helpers` list).
4. **Avoid Go keywords in shader identifiers**: `types.KageSafeIdent` rewrites Go
   reserved words safely; auto-lifted uniforms use exported `U_<name>` prefixes
   as required by Kage.
5. **Bounded constant loops**: `for` loop bounds must be literals, top-level
   `const`s (including `CONST_ARR.length`), or wrapped with `comptime(n)`. Dynamic
   auto-uniform loop bounds are rejected statically by `checkConstForBound`.

## Adding a new built-in effect (`stdlib/effects/`)

1. Choose the right category file in `stdlib/effects/`:
   `color.ts`, `blur.ts`, `reveal.ts`, `distort.ts`, `stylize.ts`,
   `generate.ts`, or `transform.ts`.
2. Export a plain function returning `shader.color(...)`, `shader.layer(...)`,
   or `shader.distort(...)` (and `if (opts?.enabled === false) return null;`).
   Closure-captured variables (`number`, `vec2/3/4`, `parseColorRGB/RGBA`, `degDir`)
   are automatically lifted into uniforms without manual `uniforms`/`helpers` boilerplate.
3. Chain `.padding(r)` (or `.padding(dx, dy)`) whenever a `shader.layer` or
   `shader.distort` effect samples outside the element's bounds (blur, shadow,
   glow, outline, displacement).
4. Shared GPU helpers live in `stdlib/effects/common.ts` as plain functions
   with `"use gpu"` as their first statement; call them directly and Typed IR
   traces, monomorphizes, and deduplicates them automatically.
5. Re-export it from `stdlib/effects.ts` (already wildcard-exported per
   category) and add its TypeScript signature to
   [`types/anonmotion.d.ts`](../../types/anonmotion.d.ts) under
   `declare module "@anonmotion/effects"`.
6. Verify with `CGO_ENABLED=0 go test -v -run "TestAll77Effects|TestShaderCompilerEffectsAndClosureCapture|TestShaderImageHandleAutoSlot" ./internal/engine/...`.
