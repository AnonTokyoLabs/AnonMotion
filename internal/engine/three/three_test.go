package three

import (
	"math"
	"testing"

	hk "github.com/AnonTokyoLabs/haruhikage"
	"github.com/AnonTokyoLabs/haruhikage/math/curve"
	"github.com/AnonTokyoLabs/haruhikage/scene3d"
)

func TestBuildAllProceduralGeometries(t *testing.T) {
	lathePts := []float32{0.01, -0.5, 0.4, -0.2, 0.25, 0.3, 0.01, 0.5}
	extrudePts := []float32{-0.5, -0.5, 0.5, -0.5, 0.5, 0.5, -0.5, 0.5}
	tubePts := []float32{-2, 0, 0, -0.5, 1, 0.5, 0.5, -0.5, -0.5, 2, 0, 0}

	cases := []struct {
		name   string
		kind   int
		params []float32
		extra  []float32
	}{
		{"Plane", GeomPlane, []float32{2, 3, 2, 2}, nil},
		{"Box", GeomBox, []float32{1, 2, 3, 2, 2, 2}, nil},
		{"Sphere", GeomSphere, []float32{1, 24, 16}, nil},
		{"Cylinder", GeomCylinder, []float32{0.5, 1, 2, 16, 2, 0}, nil},
		{"Torus", GeomTorus, []float32{1, 0.3, 12, 24, float32(math.Pi * 2)}, nil},
		{"TorusKnot", GeomTorusKnot, []float32{1, 0.25, 48, 8, 2, 3}, nil},
		{"Circle", GeomCircle, []float32{1, 24}, nil},
		{"Ring", GeomRing, []float32{0.4, 1.0, 24, 2}, nil},
		{"Lathe", GeomLathe, []float32{16}, lathePts},
		{"Capsule", GeomCapsule, []float32{0.4, 1.0, 4, 12}, nil},
		{"Icosahedron", GeomIcosahedron, []float32{1, 1}, nil},
		{"Octahedron", GeomOctahedron, []float32{1, 0}, nil},
		{"Tetrahedron", GeomTetrahedron, []float32{1, 0}, nil},
		{"Dodecahedron", GeomDodecahedron, []float32{1, 0}, nil},
		{"Extrude", GeomExtrude, []float32{0.4, 1, 0.05, 0.05}, extrudePts},
		{"Tube", GeomTube, []float32{24, 0.15, 8, 0, 0.5}, tubePts},
	}

	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			m, err := BuildGeometry(tc.kind, tc.params, tc.extra)
			if err != nil {
				t.Fatalf("BuildGeometry(%s) failed: %v", tc.name, err)
			}
			if m == nil || m.VertexCount() == 0 || m.IndexCount() == 0 || m.IndexCount()%3 != 0 {
				t.Fatalf("invalid mesh for %s: verts=%d idx=%d", tc.name, m.VertexCount(), m.IndexCount())
			}
			vc := uint32(m.VertexCount())
			for _, idx := range m.Indices {
				if idx >= vc {
					t.Fatalf("%s: out-of-range index %d >= %d", tc.name, idx, vc)
				}
			}
			for i, v := range m.Vertices {
				for c := 0; c < 3; c++ {
					if math.IsNaN(float64(v.Pos[c])) || math.IsInf(float64(v.Pos[c]), 0) {
						t.Fatalf("%s: vertex %d has non-finite pos %v", tc.name, i, v.Pos)
					}
					if math.IsNaN(float64(v.Normal[c])) || math.IsInf(float64(v.Normal[c]), 0) {
						t.Fatalf("%s: vertex %d has non-finite normal %v", tc.name, i, v.Normal)
					}
				}
			}
			// Round-trip MeshToArrays
			pos, norm, uv, idx := MeshToArrays(m)
			if len(pos) != m.VertexCount()*3 || len(norm) != m.VertexCount()*3 || len(uv) != m.VertexCount()*2 || len(idx) != m.IndexCount() {
				t.Fatalf("%s: MeshToArrays length mismatch", tc.name)
			}
		})
	}

	// Deterministic spec hash
	h1 := HashGeometrySpec(GeomSphere, []float32{1, 32, 24}, nil)
	h2 := HashGeometrySpec(GeomSphere, []float32{1, 32, 24}, nil)
	h3 := HashGeometrySpec(GeomSphere, []float32{2, 32, 24}, nil)
	if h1 != h2 || h1 == h3 {
		t.Fatalf("HashGeometrySpec invariant failed: h1=%x h2=%x h3=%x", h1, h2, h3)
	}
}

func TestComputeNormalsAndMergeMeshes(t *testing.T) {
	pos := []float32{0, 0, 0, 1, 0, 0, 0, 1, 0}
	idx := []uint32{0, 1, 2}
	n := ComputeVertexNormals(pos, idx)
	if len(n) != 9 {
		t.Fatalf("expected 9 normal floats, got %d", len(n))
	}
	for i := 0; i < 3; i++ {
		if math.Abs(float64(n[i*3+2]-1)) > 1e-5 {
			t.Fatalf("vertex %d normal=%v, want (0,0,1)", i, n[i*3:i*3+3])
		}
	}

	b, _ := BuildGeometry(GeomBox, []float32{1, 1, 1}, nil)
	p, _ := BuildGeometry(GeomPlane, []float32{2, 2}, nil)
	merged := MergeMeshes([]*scene3d.Mesh{b, p})
	if merged.VertexCount() != b.VertexCount()+p.VertexCount() {
		t.Fatalf("merged vertex count=%d, want %d", merged.VertexCount(), b.VertexCount()+p.VertexCount())
	}
	if merged.IndexCount() != b.IndexCount()+p.IndexCount() {
		t.Fatalf("merged index count=%d, want %d", merged.IndexCount(), b.IndexCount()+p.IndexCount())
	}
}

func TestComposeMatricesAndPackInstances(t *testing.T) {
	positions := []float32{1, 2, 3, -4, 5, 6}
	rotations := []float32{0, float32(math.Pi / 2), 0, 0, 0, 0}
	scales := []float32{2, 3}
	mats := make([]float32, 32)
	ComposeMatrices(positions, rotations, scales, 2, mats)

	// Instance 0: scale 2, rotY pi/2, pos (1,2,3) -> col0=(0,0,-2,0), col1=(0,2,0,0), col2=(2,0,0,0), col3=(1,2,3,1)
	want0 := [16]float32{0, 0, -2, 0, 0, 2, 0, 0, 2, 0, 0, 0, 1, 2, 3, 1}
	for i := 0; i < 16; i++ {
		if math.Abs(float64(mats[i]-want0[i])) > 1e-4 {
			t.Fatalf("mats[0][%d]=%v, want %v", i, mats[i], want0[i])
		}
	}
	// Instance 1: scale 3, no rot, pos (-4,5,6)
	if mats[16] != 3 || mats[21] != 3 || mats[26] != 3 || mats[28] != -4 || mats[29] != 5 || mats[30] != 6 {
		t.Fatalf("unexpected instance 1 matrix: %v", mats[16:32])
	}

	// PackInstances with parent translation (+10, 0, 0) + colors
	parent := []float32{1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 10, 0, 0, 1}
	colors := []float32{0.5, 0.6, 0.7, 1, 0.1, 0.2, 0.3, 0.8}
	insts := PackInstances(parent, mats, colors, nil, 2)
	if len(insts) != 2 {
		t.Fatalf("got %d instances, want 2", len(insts))
	}
	if math.Abs(float64(insts[0].World[12]-11)) > 1e-4 || math.Abs(float64(insts[1].World[12]-6)) > 1e-4 {
		t.Fatalf("parent translation failed: inst0.tx=%v inst1.tx=%v", insts[0].World[12], insts[1].World[12])
	}
	if insts[1].Color != [4]float32{0.1, 0.2, 0.3, 0.8} {
		t.Fatalf("color mismatch: %v", insts[1].Color)
	}
}

func TestEvalCatmullRom3D(t *testing.T) {
	// Straight line along X from 0 to 10: arc length must be ~10, midpoint at (5,0,0), tangent (1,0,0).
	pts := []float32{0, 0, 0, 3, 0, 0, 7, 0, 0, 10, 0, 0}
	pos, tan, totalLen := curve.EvalCatmullRom3D(pts, false, 0.5, 0.5)
	if math.Abs(float64(totalLen-10)) > 0.05 {
		t.Fatalf("totalLen=%v, want ~10", totalLen)
	}
	if math.Abs(float64(pos[0]-5)) > 0.05 || math.Abs(float64(pos[1])) > 1e-4 || math.Abs(float64(pos[2])) > 1e-4 {
		t.Fatalf("midpoint=%v, want ~(5,0,0)", pos)
	}
	if math.Abs(float64(tan[0]-1)) > 1e-3 {
		t.Fatalf("tangent=%v, want ~(1,0,0)", tan)
	}
	// Second call hits arc-length LUT cache and must match bit-identically.
	pos2, tan2, len2 := curve.EvalCatmullRom3D(pts, false, 0.5, 0.5)
	if pos != pos2 || tan != tan2 || totalLen != len2 {
		t.Fatalf("cached eval mismatch: (%v,%v,%v) vs (%v,%v,%v)", pos, tan, totalLen, pos2, tan2, len2)
	}
}

func TestFlatBufferDecoders(t *testing.T) {
	hdr := make([]float32, HeaderBufLen)
	hdr[0] = 4
	hdr[1], hdr[2], hdr[3], hdr[4] = 0.1, 0.2, 0.3, 1
	hdr[5] = float32(scene3d.ToneMappingACES)
	hdr[6] = 1.25
	hdr[7] = float32(scene3d.EnvStudio)
	hdr[9] = 0.8
	hdr[11] = 1
	hdr[13] = float32(scene3d.FogLinear)
	hdr[14], hdr[15], hdr[16] = 0.05, 0.06, 0.07
	hdr[17], hdr[18] = 5, 30
	hdr[20], hdr[21] = 2.0, 0.35
	var f hk.Frame3D
	ApplyFrameHeaderBuf(&f, hdr)
	if f.MSAA != 4 || f.ToneMapping != scene3d.ToneMappingACES || !f.EnvBackground || f.Fog.Mode != scene3d.FogLinear || f.Fog.Far != 30 || f.Supersample != 2.0 || f.Sharpen != 0.35 {
		t.Fatalf("ApplyFrameHeaderBuf mismatch: %+v", f)
	}

	matBuf := make([]float32, MaterialBufLen)
	matBuf[0] = float32(scene3d.MaterialPBR)
	matBuf[1], matBuf[2], matBuf[3], matBuf[4] = 0.8, 0.2, 0.1, 0.9
	matBuf[9] = 0.15
	matBuf[10] = 0.85
	matBuf[11] = 1.0
	matBuf[18] = float32(scene3d.SideDouble)
	matBuf[19] = float32(MatFlagTransparent | MatFlagDepthTest | MatFlagToneMapped | MatFlagWireframe | MatFlagNoFog)
	matBuf[20] = float32(scene3d.BlendingAdditive)
	m := DecodeMaterialBuf(matBuf)
	if m.Kind != scene3d.MaterialPBR || !m.Transparent || m.DepthWrite || !m.DepthTest ||
		m.Side != scene3d.SideDouble || m.Clearcoat != 1.0 || !m.Wireframe || !m.NoFog || m.Blending != scene3d.BlendingAdditive {
		t.Fatalf("DecodeMaterialBuf mismatch: %+v", m)
	}
}

func BenchmarkBuildSphere64x48(b *testing.B) {
	params := []float32{1, 64, 48}
	b.ReportAllocs()
	for i := 0; i < b.N; i++ {
		_, _ = BuildGeometry(GeomSphere, params, nil)
	}
}

func BenchmarkComposeMatrices2000(b *testing.B) {
	const n = 2000
	pos := make([]float32, n*3)
	rot := make([]float32, n*3)
	scl := make([]float32, n*3)
	out := make([]float32, n*16)
	for i := 0; i < n; i++ {
		pos[i*3] = float32(i) * 0.01
		rot[i*3+1] = float32(i) * 0.003
		scl[i*3], scl[i*3+1], scl[i*3+2] = 1, 1, 1
	}
	b.ReportAllocs()
	b.ResetTimer()
	for i := 0; i < b.N; i++ {
		ComposeMatrices(pos, rot, scl, n, out)
	}
}

func BenchmarkPackInstances2000(b *testing.B) {
	const n = 2000
	parent := []float32{1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 1, 2, 3, 1}
	mats := make([]float32, n*16)
	cols := make([]float32, n*4)
	for i := 0; i < n; i++ {
		mats[i*16] = 1
		mats[i*16+5] = 1
		mats[i*16+10] = 1
		mats[i*16+15] = 1
		cols[i*4+3] = 1
	}
	b.ReportAllocs()
	b.ResetTimer()
	for i := 0; i < b.N; i++ {
		_ = PackInstances(parent, mats, cols, nil, n)
	}
}

func BenchmarkEvalCatmullRom3D(b *testing.B) {
	pts := []float32{-4, 2, 8, -1, 3, 6, 2, 1.5, 5, 5, 2.5, 7}
	// Warm the LUT cache once
	curve.EvalCatmullRom3D(pts, false, 0.5, 0.25)
	b.ReportAllocs()
	b.ResetTimer()
	for i := 0; i < b.N; i++ {
		u := float32(i%1000) / 1000.0
		_, _, _ = curve.EvalCatmullRom3D(pts, false, 0.5, u)
	}
}
