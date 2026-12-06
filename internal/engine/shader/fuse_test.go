package shader

import (
	"strings"
	"testing"
)

func TestFuseEffectsCompile(t *testing.T) {
	layerSrc := `package main

var Intensity float

func helperA(v vec3) float {
	return dot(v, vec3(0.2126, 0.7152, 0.0722))
}

func LayerEffect(pos vec2) vec4 {
	c := layerSample(pos)
	return vec4(c.rgb * Intensity + vec3(helperA(c.rgb) * 0.01), c.a)
}
`
	colorA := `package main

var Intensity float

func helperA(v vec3) float {
	return v.r + v.g + v.b
}

func ColorEffect(pos vec2, c vec4) vec4 {
	return vec4(c.rgb + vec3(Intensity * helperA(c.rgb) * 0.01), c.a)
}
`
	colorB := `package main

var Amount float

func ColorEffect(pos vec2, c vec4) vec4 {
	return vec4(c.rgb * (1.0 - Amount), c.a)
}
`

	kage, uMaps, err := BuildFusedKage([]string{layerSrc, colorA, colorB})
	if err != nil {
		t.Fatalf("BuildFusedKage(layer+2color): %v", err)
	}
	if !strings.Contains(kage, "func LayerEffect(") {
		t.Fatalf("expected LayerEffect entry, got:\n%s", kage)
	}
	if uMaps[0]["Intensity"] != "S0_Intensity" || uMaps[1]["Intensity"] != "S1_Intensity" || uMaps[2]["Amount"] != "S2_Amount" {
		t.Fatalf("unexpected uniform maps: %#v", uMaps)
	}
	if _, _, err := FuseEffects([]string{layerSrc, colorA, colorB}); err != nil {
		t.Fatalf("FuseEffects(layer+2color) compile failed: %v\n%s", err, kage)
	}

	kage2, _, err := BuildFusedKage([]string{colorA, colorB})
	if err != nil {
		t.Fatalf("BuildFusedKage(2color): %v", err)
	}
	if !strings.Contains(kage2, "func ColorEffect(") {
		t.Fatalf("expected ColorEffect entry, got:\n%s", kage2)
	}
	if _, _, err := FuseEffects([]string{colorA, colorB}); err != nil {
		t.Fatalf("FuseEffects(2color) compile failed: %v\n%s", err, kage2)
	}
}
