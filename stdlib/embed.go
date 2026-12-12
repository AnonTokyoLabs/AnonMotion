// Package stdlib embeds AnonMotion's modular TypeScript standard library
// directly into the pure-Go binary via //go:embed.
package stdlib

import (
	"embed"
	"fmt"
	"path"
	"strings"
)

//go:embed *.ts effects/*.ts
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
		Aliases:   []string{"anonmotion/" + name, "anon:" + name},
		Summary:   summary,
	}
}

func fxMod(name string, withAlias bool) ModuleInfo {
	m := ModuleInfo{Canonical: "@anonmotion/effects/" + name, File: "effects/" + name + ".ts", Internal: true}
	if withAlias {
		m.Aliases = []string{"anonmotion/effects/" + name}
	}
	return m
}

// Modules lists every built-in AnonMotion standard library module.
var Modules = []ModuleInfo{
	{
		Canonical: "anonmotion", File: "index.ts",
		Aliases: []string{"@anonmotion", "anon:index"},
		Summary: "Umbrella barrel re-exporting core, easing, animation, ui, player, canvas, shader, shapes & layout",
	},
	{
		Canonical: "@anonmotion/jsx-runtime", File: "jsx-runtime.ts",
		Aliases: []string{"@anonmotion/jsx-dev-runtime", "anonmotion/jsx-runtime", "anonmotion/jsx-dev-runtime", "anon:jsx-runtime"},
		Summary: "Automatic JSX runtime (Fragment, jsx, jsxs, jsxDEV)",
	},
	pubMod("core", "Composition, Still, Folder, Context, frame/asset/input/static hooks, Sequence, Series, Loop, Layer, AbsoluteFill, Freeze, Camera, audio, prefetch, random"),
	pubMod("easing", "Easing curves & combinators (bezier, cubic, elastic, back, bounce, in/out/inOut)"),
	pubMod("animation", "interpolate, interpolateColor(s), spring, springIn, measureSpring, stepFrame, transform builders, useMotionTiming, StaggeredMotion, AnimatedText, TypeWriter, AnimatedCounter, GradientTransition"),
	{Canonical: "@anonmotion/animation/motion", File: "motion.ts", Internal: true},
	pubMod("ui", "Native MyGo UI & drawing primitives (Column, Row, Box, Text, Image, Img, Path, Canvas, PixelCanvas, ShaderFill)"),
	pubMod("canvas", "Pure-JS HTML5 Canvas 2D runtime, Path2D, and createVirtualCanvas backed by flat Float32Array command buffer"),
	pubMod("shader", "Write GPU shaders in pure TypeScript (shader / shader.color / shader.layer / shader.distort, 'use gpu', Sampler -> Typed IR Kage compiler)"),
	pubMod("effects", "79 composable GPU effects across Color, Blur & Shadow, Reveal, Distort, Stylize, Generate & Transform"),
	pubMod("player", "Embeddable <Player> component for nested composition previews"),
	pubMod("transitions", "TransitionSeries, linearTiming, springTiming, fade, slide, wipe, flip, clockWipe"),
	pubMod("shapes", "SVG shape generators (makeRect, makeCircle, makeTriangle, makePolygon, makeStar, makeEllipse, makePie) & geometry helpers"),
	pubMod("paths", "SVG path measurement & manipulation (getLength, getPointAtLength, getTangentAtLength, evolvePath, reversePath, scalePath, translatePath)"),
	pubMod("noise", "Deterministic seeded Simplex noise (noise2D, noise3D, noise4D)"),
	pubMod("layout", "Text measurement & layout utilities (measureText, fitText, fillTextBox, rasterizeGlyph, framesFromSeconds)"),
	pubMod("gif", "Frame-accurate animated GIF & WebP playback (<Gif>, getGifFrameIndex)"),
	pubMod("fonts", "Local, remote HTTP(S), and cached Google Fonts loaders (loadFont, loadGoogleFont)"),
	pubMod("motion-blur", "Per-element motion trail & local shutter blur (<Trail>, <CameraMotionBlur>)"),
	pubMod("lottie", "Pure-TS Lottie JSON vector animation player rendered on GPU Canvas 2D (<Lottie>, getLottieDurationInFrames)"),
	pubMod("media-utils", "Audio/video metadata, pure-Go FFT visualizeAudio, visualizeAudioWaveform, and createSmoothSvgPath"),
	pubMod("captions", "SRT/VTT subtitle parsing, serialization, and word-level TikTok/karaoke caption paging"),
	pubMod("3d", "Three.js-style 3D transforms with quaternion SLERP (Transform3D, interpolateTransform) and virtual camera stage (Scene3D, Step, Object3D, useScene3D)"),
	pubMod("particles", "Deterministic declarative particle system (Particles, Spawner, Behavior, simulateParticles, physics & lifecycle behaviors)"),
	fxMod("common", false),
	fxMod("color", true),
	fxMod("blur", true),
	fxMod("reveal", true),
	fxMod("distort", true),
	fxMod("stylize", true),
	fxMod("generate", true),
	fxMod("transform", true),
}

var (
	aliasToInfo map[string]ModuleInfo
	fileToInfo  map[string]ModuleInfo
)

func init() {
	aliasToInfo = make(map[string]ModuleInfo, len(Modules)*3)
	fileToInfo = make(map[string]ModuleInfo, len(Modules))
	for _, m := range Modules {
		aliasToInfo[m.Canonical] = m
		fileToInfo[m.File] = m
		for _, a := range m.Aliases {
			aliasToInfo[a] = m
		}
	}
}

// Resolve maps any bare specifier to its canonical ModuleInfo.
func Resolve(specifier string) (ModuleInfo, bool) {
	if m, ok := aliasToInfo[specifier]; ok {
		return m, true
	}
	for _, prefix := range []string{"@anonmotion/effects/", "anonmotion/effects/", "anon:effects/"} {
		if strings.HasPrefix(specifier, prefix) {
			m, ok := aliasToInfo["@anonmotion/effects"]
			return m, ok
		}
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
