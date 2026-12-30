// Package stdlib embeds AnonMotion's modular TypeScript standard library
// directly into the pure-Go binary via //go:embed.
package stdlib

import (
	"embed"
	"fmt"
	"path"
	"strings"
)

//go:embed *.ts effects/*.ts 3d/*.ts
var FS embed.FS

// ModuleInfo describes one built-in standard library module.
type ModuleInfo struct {
	Canonical string
	File      string
	Aliases   []string
	Summary   string
	Internal  bool
}

func pubMod(name, summary string) ModuleInfo {
	return ModuleInfo{
		Canonical: "@anonmotion/" + name,
		File:      name + ".ts",
		Summary:   summary,
	}
}

func fxMod(name string) ModuleInfo {
	return ModuleInfo{
		Canonical: "@anonmotion/effects/" + name,
		File:      "effects/" + name + ".ts",
		Internal:  true,
	}
}

// Modules lists every built-in AnonMotion standard library module.
var Modules = []ModuleInfo{
	{
		Canonical: "anonmotion",
		File:      "index.ts",
		Summary:   "Core Remotion-aligned API: Composition, Still, Folder, Sequence, Series, Loop, Freeze, AbsoluteFill, Camera, Box, Row, Column, Text, Spacer, Img, Video, OffthreadVideo, Audio, AnimatedImage, hooks, Easing, interpolate, interpolateColors, spring, measureSpring, random, staticFile",
	},
	{
		Canonical: "anonmotion/jsx-runtime",
		File:      "jsx-runtime.ts",
		Aliases:   []string{"anonmotion/jsx-dev-runtime"},
		Summary:   "Automatic JSX runtime (Fragment, jsx, jsxs, jsxDEV)",
	},
	{Canonical: "@anonmotion/_internal/core", File: "core.ts", Internal: true},
	{Canonical: "@anonmotion/_internal/easing", File: "easing.ts", Internal: true},
	{Canonical: "@anonmotion/_internal/animation", File: "animation.ts", Internal: true},
	{Canonical: "@anonmotion/_internal/motion", File: "motion.ts", Internal: true},
	pubMod("canvas", "Canvas & PixelCanvas drawing primitives, pure-JS HTML5 Canvas 2D runtime, Path2D, and createVirtualCanvas"),
	pubMod("shader", "ShaderFill and GPU shaders in pure TypeScript (shader / shader.color / shader.layer / shader.distort, 'use gpu', Sampler -> Typed IR GPU shader compiler)"),
	pubMod("effects", "79 composable GPU effects across Color, Blur & Shadow, Reveal, Distort, Stylize, Generate & Transform"),
	pubMod("player", "Embeddable <Player> component for nested composition previews"),
	pubMod("transitions", "TransitionSeries, linearTiming, springTiming, fade, slide, wipe, flip, clockWipe"),
	pubMod("shapes", "SVG shape generators (makeRect, makeCircle, makeTriangle, makePolygon, makeStar, makeEllipse, makePie), <Path>, & geometry helpers"),
	pubMod("paths", "SVG <Path> primitive, path measurement & manipulation (getLength, getPointAtLength, getTangentAtLength, evolvePath, reversePath, scalePath, translatePath)"),
	pubMod("noise", "Deterministic seeded Simplex noise (noise2D, noise3D, noise4D)"),
	{
		Canonical: "@anonmotion/layout-utils",
		File:      "layout.ts",
		Summary:   "Text measurement & layout utilities (measureText, fitText, fillTextBox, rasterizeGlyph, framesFromSeconds)",
	},
	pubMod("gif", "Frame-accurate animated GIF & WebP playback (<Gif>, getGifFrameIndex)"),
	pubMod("fonts", "Local and remote HTTP(S) font loader (loadFont)"),
	pubMod("google-fonts", "Cached Google Fonts loader (loadGoogleFont)"),
	pubMod("motion-blur", "Per-element motion trail & local shutter blur (<Trail>, <CameraMotionBlur>)"),
	pubMod("lottie", "Pure-TS Lottie JSON vector animation player rendered on GPU Canvas 2D (<Lottie>, getLottieDurationInFrames)"),
	pubMod("media-utils", "Audio/video metadata, pure-Go FFT visualizeAudio, visualizeAudioWaveform, and createSmoothSvgPath"),
	pubMod("captions", "SRT/VTT subtitle parsing, serialization, and word-level TikTok/karaoke caption paging"),
	{
		Canonical: "@anonmotion/three",
		File:      "3d/index.ts",
		Summary:   "Unified 2.5D & Hardware GPU 3D engine (ThreeCanvas, useThree, Three.js math, Object3D scene graph, 17 Go-built procedural geometries, Basic/PBR/ShaderMaterial, Transform3D, Step camera choreography, Element3D, RenderTexture, static GLB/HDRI)",
	},
	{Canonical: "@anonmotion/three/math", File: "3d/math.ts", Internal: true},
	{Canonical: "@anonmotion/three/object3d", File: "3d/object3d.ts", Internal: true},
	{Canonical: "@anonmotion/three/geom", File: "3d/geom.ts", Internal: true},
	{Canonical: "@anonmotion/three/camera", File: "3d/camera.ts", Internal: true},
	{Canonical: "@anonmotion/three/skinning", File: "3d/skinning.ts", Internal: true},
	{Canonical: "@anonmotion/three/scene", File: "3d/scene.ts", Internal: true},
	pubMod("particles", "Deterministic declarative particle system (Particles, Spawner, Behavior, simulateParticles, physics & lifecycle behaviors)"),
	fxMod("common"),
	fxMod("color"),
	fxMod("blur"),
	fxMod("reveal"),
	fxMod("distort"),
	fxMod("stylize"),
	fxMod("generate"),
	fxMod("transform"),
}

var (
	aliasToInfo map[string]ModuleInfo
	fileToInfo  map[string]ModuleInfo
)

func init() {
	aliasToInfo = make(map[string]ModuleInfo, len(Modules)*2)
	fileToInfo = make(map[string]ModuleInfo, len(Modules))
	for _, m := range Modules {
		aliasToInfo[m.Canonical] = m
		fileToInfo[m.File] = m
		for _, a := range m.Aliases {
			aliasToInfo[a] = m
		}
	}
}

// Resolve maps a bare module specifier to its canonical ModuleInfo.
func Resolve(specifier string) (ModuleInfo, bool) {
	if m, ok := aliasToInfo[specifier]; ok {
		return m, true
	}
	if strings.HasPrefix(specifier, "@anonmotion/effects/") {
		m, ok := aliasToInfo["@anonmotion/effects"]
		return m, ok
	}
	return ModuleInfo{}, false
}

// ResolveRelative resolves a relative import originating from inside a stdlib module.
func ResolveRelative(referrerCanonical, specifier string) (ModuleInfo, bool) {
	if !strings.HasPrefix(specifier, "./") && !strings.HasPrefix(specifier, "../") {
		return ModuleInfo{}, false
	}
	baseDir := "."
	if refInfo, ok := aliasToInfo[referrerCanonical]; ok {
		baseDir = path.Dir(refInfo.File)
	}
	clean := strings.TrimPrefix(path.Clean(path.Join(baseDir, specifier)), "./")
	if !strings.HasSuffix(clean, ".ts") {
		clean += ".ts"
	}
	m, ok := fileToInfo[clean]
	return m, ok
}

// IsStdlibModule reports whether moduleName is a canonical stdlib module identifier.
func IsStdlibModule(moduleName string) bool {
	_, ok := aliasToInfo[moduleName]
	return ok
}

// ReadSource returns the embedded TypeScript source for a canonical stdlib module.
func ReadSource(canonical string) (string, string, error) {
	m, ok := aliasToInfo[canonical]
	if !ok {
		return "", "", fmt.Errorf("stdlib: unknown module %q", canonical)
	}
	b, err := FS.ReadFile(m.File)
	if err != nil {
		return "", "", fmt.Errorf("stdlib: read %s: %w", m.File, err)
	}
	return m.File, string(b), nil
}
