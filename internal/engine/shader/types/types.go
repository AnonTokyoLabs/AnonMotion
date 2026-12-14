// Package types defines the GPU shader type system, sampler slots, source spans,
// swizzle resolution, and type-unification helpers (analogous to go/types).
package types

import (
	"fmt"
	"strconv"
	"strings"

	"github.com/AnonTokyoLabs/AnonMotion/internal/adt"
)

// Span records a source location for compiler diagnostics.
type Span struct {
	File string
	Line int
	Col  int
}

// Errorf formats a diagnostic error prefixed with file:line when available.
func (s Span) Errorf(format string, args ...any) error {
	msg := fmt.Sprintf(format, args...)
	if s.File != "" && s.Line > 0 {
		return fmt.Errorf("%s:%d: %s", s.File, s.Line, msg)
	}
	if s.Line > 0 {
		return fmt.Errorf("line %d: %s", s.Line, msg)
	}
	return fmt.Errorf("%s", msg)
}

// Kind identifies the category of a shader Type.
type Kind uint8

const (
	Unknown Kind = iota
	Void
	Bool
	Int
	Uint
	Float
	Vec2
	Vec3
	Vec4
	IVec2
	IVec3
	IVec4
	UVec2
	UVec3
	UVec4
	Mat2
	Mat3
	Mat4
	Array
	Sampler
	Context
)

// Type represents a static GPU shader type.
type Type struct {
	Kind     Kind
	Elem     *Type // for Array
	ArrayLen int   // for Array
}

var (
	TypeVoid    = Type{Kind: Void}
	TypeBool    = Type{Kind: Bool}
	TypeInt     = Type{Kind: Int}
	TypeUint    = Type{Kind: Uint}
	TypeFloat   = Type{Kind: Float}
	TypeVec2    = Type{Kind: Vec2}
	TypeVec3    = Type{Kind: Vec3}
	TypeVec4    = Type{Kind: Vec4}
	TypeIVec2   = Type{Kind: IVec2}
	TypeIVec3   = Type{Kind: IVec3}
	TypeIVec4   = Type{Kind: IVec4}
	TypeUVec2   = Type{Kind: UVec2}
	TypeUVec3   = Type{Kind: UVec3}
	TypeUVec4   = Type{Kind: UVec4}
	TypeMat2    = Type{Kind: Mat2}
	TypeMat3    = Type{Kind: Mat3}
	TypeMat4    = Type{Kind: Mat4}
	TypeSampler = Type{Kind: Sampler}
	TypeContext = Type{Kind: Context}
)

// ArrayOf constructs a fixed-length array shader type.
func ArrayOf(elem Type, n int) Type {
	e := elem
	return Type{Kind: Array, Elem: &e, ArrayLen: n}
}

// Parse parses a Kage/shader type name such as "vec3" or "[4]vec4".
func Parse(kageType string) (Type, bool) {
	s := normalizeName(kageType)
	if strings.HasPrefix(s, "[") {
		if closeIdx := strings.IndexByte(s, ']'); closeIdx > 1 {
			n, err := strconv.Atoi(s[1:closeIdx])
			if err == nil && n > 0 {
				if elem, ok := Parse(s[closeIdx+1:]); ok {
					return ArrayOf(elem, n), true
				}
			}
		}
		return Type{}, false
	}
	switch s {
	case "", "void":
		return TypeVoid, true
	case "bool":
		return TypeBool, true
	case "int":
		return TypeInt, true
	case "uint":
		return TypeUint, true
	case "float":
		return TypeFloat, true
	case "vec2":
		return TypeVec2, true
	case "vec3":
		return TypeVec3, true
	case "vec4":
		return TypeVec4, true
	case "ivec2":
		return TypeIVec2, true
	case "ivec3":
		return TypeIVec3, true
	case "ivec4":
		return TypeIVec4, true
	case "uvec2":
		return TypeUVec2, true
	case "uvec3":
		return TypeUVec3, true
	case "uvec4":
		return TypeUVec4, true
	case "mat2":
		return TypeMat2, true
	case "mat3":
		return TypeMat3, true
	case "mat4":
		return TypeMat4, true
	case "sampler":
		return TypeSampler, true
	case "context":
		return TypeContext, true
	}
	return Type{}, false
}

func normalizeName(s string) string {
	s = strings.TrimSpace(s)
	switch s {
	case "number", "f32":
		return "float"
	case "i32":
		return "int"
	case "u32":
		return "uint"
	case "boolean":
		return "bool"
	}
	return s
}

func (t Type) Equals(o Type) bool {
	if t.Kind != o.Kind {
		return false
	}
	if t.Kind == Array {
		return t.ArrayLen == o.ArrayLen && t.Elem != nil && o.Elem != nil && t.Elem.Equals(*o.Elem)
	}
	return true
}

func (t Type) IsInt() bool      { return t.Kind == Int || t.Kind == Uint }
func (t Type) IsScalar() bool   { return t.Kind == Float || t.Kind == Int || t.Kind == Uint }
func (t Type) IsFloatVec() bool { return t.Kind >= Vec2 && t.Kind <= Vec4 }
func (t Type) IsIntVec() bool   { return t.Kind >= IVec2 && t.Kind <= UVec4 }
func (t Type) IsVec() bool      { return t.IsFloatVec() || t.IsIntVec() }
func (t Type) IsMat() bool      { return t.Kind >= Mat2 && t.Kind <= Mat4 }

func (t Type) Lanes() int {
	switch t.Kind {
	case Vec2, IVec2, UVec2, Mat2:
		return 2
	case Vec3, IVec3, UVec3, Mat3:
		return 3
	case Vec4, IVec4, UVec4, Mat4:
		return 4
	case Float, Int, Uint, Bool:
		return 1
	}
	return 0
}

func (t Type) ScalarType() Type {
	switch {
	case t.Kind >= Vec2 && t.Kind <= Vec4, t.Kind == Float, t.IsMat():
		return TypeFloat
	case t.Kind >= IVec2 && t.Kind <= IVec4, t.Kind == Int:
		return TypeInt
	case t.Kind >= UVec2 && t.Kind <= UVec4, t.Kind == Uint:
		return TypeUint
	}
	return t
}

// FloatVec returns float / vec2 / vec3 / vec4 for lanes 1..4.
func FloatVec(lanes int) Type {
	switch lanes {
	case 1:
		return TypeFloat
	case 2:
		return TypeVec2
	case 3:
		return TypeVec3
	case 4:
		return TypeVec4
	}
	return Type{}
}

// MatOf constructs a square float matrix type (mat2..mat4) for dim 2..4.
func MatOf(dim int) Type {
	switch dim {
	case 2:
		return TypeMat2
	case 3:
		return TypeMat3
	case 4:
		return TypeMat4
	}
	return Type{}
}

// VecOf constructs a vector type with the given scalar element type and lane count.
func VecOf(scalar Type, lanes int) Type {
	if lanes == 1 {
		return scalar
	}
	if lanes < 2 || lanes > 4 {
		return Type{}
	}
	switch scalar.Kind {
	case Float:
		return FloatVec(lanes)
	case Int:
		return Type{Kind: IVec2 + Kind(lanes-2)}
	case Uint:
		return Type{Kind: UVec2 + Kind(lanes-2)}
	}
	return Type{}
}

func (t Type) KageName() string {
	switch t.Kind {
	case Void:
		return ""
	case Bool:
		return "bool"
	case Int:
		return "int"
	case Uint:
		return "uint"
	case Float:
		return "float"
	case Vec2:
		return "vec2"
	case Vec3:
		return "vec3"
	case Vec4:
		return "vec4"
	case IVec2:
		return "ivec2"
	case IVec3:
		return "ivec3"
	case IVec4:
		return "ivec4"
	case UVec2:
		return "uvec2"
	case UVec3:
		return "uvec3"
	case UVec4:
		return "uvec4"
	case Mat2:
		return "mat2"
	case Mat3:
		return "mat3"
	case Mat4:
		return "mat4"
	case Array:
		if t.Elem != nil {
			return fmt.Sprintf("[%d]%s", t.ArrayLen, t.Elem.KageName())
		}
	case Sampler:
		return "sampler"
	case Context:
		return "context"
	}
	return "unknown"
}

func (t Type) String() string { return t.KageName() }

// HLSLName returns the HLSL type name for local variables, parameters, and casts.
func (t Type) HLSLName() string {
	switch t.Kind {
	case Void:
		return "void"
	case Bool:
		return "bool"
	case Int:
		return "int"
	case Uint:
		return "uint"
	case Float:
		return "float"
	case Vec2:
		return "float2"
	case Vec3:
		return "float3"
	case Vec4:
		return "float4"
	case IVec2:
		return "int2"
	case IVec3:
		return "int3"
	case IVec4:
		return "int4"
	case UVec2:
		return "uint2"
	case UVec3:
		return "uint3"
	case UVec4:
		return "uint4"
	case Mat2:
		return "float2x2"
	case Mat3:
		return "float3x3"
	case Mat4:
		return "float4x4"
	case Array:
		if t.Elem != nil {
			return t.Elem.HLSLName()
		}
	}
	return "float"
}

// HLSLUniformDecl returns the HLSL cbuffer member declaration (using column_major for matrices).
func (t Type) HLSLUniformDecl(name string) string {
	switch t.Kind {
	case Mat2, Mat3, Mat4:
		return "column_major " + t.HLSLName() + " " + name
	case Array:
		if t.Elem != nil {
			if t.Elem.IsMat() {
				return fmt.Sprintf("column_major %s %s[%d]", t.Elem.HLSLName(), name, t.ArrayLen)
			}
			return fmt.Sprintf("%s %s[%d]", t.Elem.HLSLName(), name, t.ArrayLen)
		}
	}
	return t.HLSLName() + " " + name
}

// CheckSwizzle validates a vector swizzle (e.g. ".xy", ".rgba") and returns its result Type.
func CheckSwizzle(vecTyp Type, fields string, span Span) (Type, error) {
	if len(fields) < 1 || len(fields) > 4 {
		return Type{}, span.Errorf("invalid vector swizzle .%s (length must be 1..4)", fields)
	}
	maxLane := vecTyp.Lanes()
	for i := 0; i < len(fields); i++ {
		var lane int
		switch fields[i] {
		case 'x', 'r', 's':
			lane = 0
		case 'y', 'g', 't':
			lane = 1
		case 'z', 'b', 'p':
			lane = 2
		case 'w', 'a', 'q':
			lane = 3
		default:
			return Type{}, span.Errorf("invalid swizzle component %q in .%s", fields[i], fields)
		}
		if lane >= maxLane {
			return Type{}, span.Errorf("swizzle %q out of bounds for %s", fields, vecTyp)
		}
	}
	return VecOf(vecTyp.ScalarType(), len(fields)), nil
}

// UnifyBranch computes the common type of two ternary/return branches.
func UnifyBranch(a, b Type) Type {
	if a.Equals(b) {
		return a
	}
	if (a.Kind == Float && b.IsInt()) || (a.IsInt() && b.Kind == Float) {
		return TypeFloat
	}
	if a.IsVec() && b.IsScalar() {
		return a
	}
	if b.IsVec() && a.IsScalar() {
		return b
	}
	return a
}

// SamplerSlot identifies a concrete Kage texture/layer/backdrop source bound to a Sampler.
type SamplerSlot uint8

const (
	SamplerNone SamplerSlot = iota
	SamplerLayer
	SamplerBackdrop
	SamplerImage0
	SamplerImage1
	SamplerImage2
	SamplerImage3
	SamplerImage4
	SamplerImage5
	SamplerImage6
)

func (s SamplerSlot) Key() string {
	switch s {
	case SamplerLayer:
		return "layer"
	case SamplerBackdrop:
		return "backdrop"
	case SamplerImage0:
		return "image0"
	case SamplerImage1:
		return "image1"
	case SamplerImage2:
		return "image2"
	case SamplerImage3:
		return "image3"
	case SamplerImage4:
		return "image4"
	case SamplerImage5:
		return "image5"
	case SamplerImage6:
		return "image6"
	}
	return "none"
}

func (s SamplerSlot) ImageIndex() int {
	if s >= SamplerImage0 && s <= SamplerImage6 {
		return int(s - SamplerImage0)
	}
	return -1
}

func (s SamplerSlot) SampleFn() string    { return s.Key() + "Sample" }
func (s SamplerSlot) SampleRawFn() string { return s.Key() + "SampleRaw" }
func (s SamplerSlot) AtFn() string        { return s.Key() + "At" }
func (s SamplerSlot) SizeFn() string {
	if s == SamplerLayer || s == SamplerBackdrop {
		return "rectSize"
	}
	return s.Key() + "Size"
}

var goReservedKeywords = adt.NewSet(
	"break", "default", "func", "interface", "select",
	"case", "defer", "go", "map", "struct",
	"chan", "else", "goto", "package", "switch",
	"const", "fallthrough", "if", "range", "type",
	"continue", "for", "import", "return", "var",
)

var hlslReservedKeywords = adt.NewSet(
	"auto", "bool", "break", "case", "cbuffer", "centroid", "char", "class",
	"clip", "column_major", "compile", "const", "continue", "default", "discard",
	"do", "double", "else", "enum", "extern", "false", "fixed", "float", "for",
	"frac", "half", "if", "in", "inline", "inout", "input", "int", "interface",
	"lerp", "line", "linear", "long", "matrix", "max", "min", "namespace",
	"nointerpolation", "noperspective", "out", "output", "packoffset", "pass",
	"point", "precise", "register", "return", "row_major", "sample", "sampler",
	"saturate", "shared", "short", "signed", "sizeof", "snorm", "static", "string",
	"struct", "switch", "tbuffer", "technique", "texture", "true", "typedef",
	"uint", "uniform", "union", "unorm", "unsigned", "vector", "void", "volatile", "while",
)

// KageSafeIdent escapes Go/Kage reserved keywords used as JS variable names.
func KageSafeIdent(name string) string {
	if goReservedKeywords.Has(name) {
		return "_k_" + name
	}
	return name
}

// HLSLSafeIdent escapes HLSL reserved keywords used as JS/IR variable names.
func HLSLSafeIdent(name string) string {
	if hlslReservedKeywords.Has(name) {
		return "_h_" + name
	}
	return name
}
