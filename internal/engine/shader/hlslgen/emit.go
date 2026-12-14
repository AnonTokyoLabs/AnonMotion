// Package hlslgen emits Direct3D 11 HLSL (vs_4_0 / ps_4_0) sub-functions and
// 16-byte aligned cbuffer layouts from validated Material3D ir.Module trees.
package hlslgen

import (
	"encoding/binary"
	"fmt"
	"math"
	"strconv"
	"strings"

	"github.com/AnonTokyoLabs/AnonMotion/internal/engine/shader/build"
	"github.com/AnonTokyoLabs/AnonMotion/internal/engine/shader/capture"
	"github.com/AnonTokyoLabs/AnonMotion/internal/engine/shader/ir"
	"github.com/AnonTokyoLabs/AnonMotion/internal/engine/shader/types"
)

// UniformSlot records the exact 16-byte HLSL cbuffer byte offset of one uniform.
type UniformSlot struct {
	Name       string
	SourcePath string
	Type       types.Type
	IsBoolFlag bool
	ByteOffset int
}

// UniformLayout describes the compiled b3 UserUniforms cbuffer layout.
type UniformLayout struct {
	Slots      []UniformSlot
	TotalBytes int // multiple of 16
}

// EmittedMaterial3D holds the HLSL snippets and static uniform layout for a 3D material shader.
type EmittedMaterial3D struct {
	HLSLUniforms string
	HLSLDisplace string
	HLSLSurface  string
	Layout       UniformLayout
}

// LayoutUniforms computes exact HLSL cbuffer packing (matching packoffset(cN.xyzw)).
func LayoutUniforms(bindings []build.UniformBinding) UniformLayout {
	align4 := func(dwords int) int {
		if dwords == 0 {
			return 0
		}
		return ((dwords + 3) / 4) * 4
	}
	slots := make([]UniformSlot, 0, len(bindings))
	head := 0 // in 32-bit dwords

	for _, ub := range bindings {
		t := ub.Type
		switch t.Kind {
		case types.Float, types.Int, types.Uint, types.Bool:
			slots = append(slots, UniformSlot{
				Name: ub.KageName, SourcePath: ub.SourcePath, Type: t,
				IsBoolFlag: ub.IsBoolFlag, ByteOffset: head * 4,
			})
			head += 1
		case types.Vec2, types.IVec2, types.UVec2:
			if head%4 >= 3 {
				head = align4(head)
			}
			slots = append(slots, UniformSlot{
				Name: ub.KageName, SourcePath: ub.SourcePath, Type: t, ByteOffset: head * 4,
			})
			head += 2
		case types.Vec3, types.IVec3, types.UVec3:
			if head%4 >= 2 {
				head = align4(head)
			}
			slots = append(slots, UniformSlot{
				Name: ub.KageName, SourcePath: ub.SourcePath, Type: t, ByteOffset: head * 4,
			})
			head += 3
		case types.Vec4, types.IVec4, types.UVec4:
			if head%4 >= 1 {
				head = align4(head)
			}
			slots = append(slots, UniformSlot{
				Name: ub.KageName, SourcePath: ub.SourcePath, Type: t, ByteOffset: head * 4,
			})
			head += 4
		case types.Mat2:
			head = align4(head)
			slots = append(slots, UniformSlot{
				Name: ub.KageName, SourcePath: ub.SourcePath, Type: t, ByteOffset: head * 4,
			})
			head += 8 // 2 columns * 4 dwords (column_major)
		case types.Mat3:
			head = align4(head)
			slots = append(slots, UniformSlot{
				Name: ub.KageName, SourcePath: ub.SourcePath, Type: t, ByteOffset: head * 4,
			})
			head += 12 // 3 columns * 4 dwords (column_major)
		case types.Mat4:
			head = align4(head)
			slots = append(slots, UniformSlot{
				Name: ub.KageName, SourcePath: ub.SourcePath, Type: t, ByteOffset: head * 4,
			})
			head += 16 // 4 columns * 4 dwords
		case types.Array:
			head = align4(head)
			slots = append(slots, UniformSlot{
				Name: ub.KageName, SourcePath: ub.SourcePath, Type: t, ByteOffset: head * 4,
			})
			elemStride := 4
			if t.Elem != nil {
				switch t.Elem.Kind {
				case types.Mat2:
					elemStride = 8
				case types.Mat3:
					elemStride = 12
				case types.Mat4:
					elemStride = 16
				default:
					elemStride = 4
				}
			}
			head += max(t.ArrayLen, 1) * elemStride
		}
	}
	return UniformLayout{
		Slots:      slots,
		TotalBytes: align4(head) * 4,
	}
}

// EmitMaterial3D prints a validated Material3D *ir.Module into D3D11 HLSL snippets.
func EmitMaterial3D(mod *ir.Module, bindings []build.UniformBinding) EmittedMaterial3D {
	layout := LayoutUniforms(bindings)

	var uBuf strings.Builder
	if len(layout.Slots) > 0 {
		uBuf.WriteString("cbuffer UserUniforms : register(b3) {\n")
		for _, sl := range layout.Slots {
			dw := sl.ByteOffset / 4
			reg := dw / 4
			comp := ""
			if rem := dw % 4; rem > 0 {
				comp = "." + string("xyzw"[rem])
			}
			fmt.Fprintf(&uBuf, "    %s : packoffset(c%d%s);\n", sl.Type.HLSLUniformDecl(sl.Name), reg, comp)
		}
		uBuf.WriteString("};\n")
	}

	var dispBuf strings.Builder
	if mod.Displace != nil {
		for _, h := range mod.DisplaceHelpers {
			emitFunc(&dispBuf, h, true)
			dispBuf.WriteString("\n\n")
		}
		emitFunc(&dispBuf, mod.Displace, true)
		dispBuf.WriteByte('\n')
	}

	var surfBuf strings.Builder
	if mod.Surface != nil {
		for _, h := range mod.SurfaceHelpers {
			emitFunc(&surfBuf, h, false)
			surfBuf.WriteString("\n\n")
		}
		emitFunc(&surfBuf, mod.Surface, false)
		surfBuf.WriteByte('\n')
	}

	return EmittedMaterial3D{
		HLSLUniforms: uBuf.String(),
		HLSLDisplace: dispBuf.String(),
		HLSLSurface:  surfBuf.String(),
		Layout:       layout,
	}
}

func emitFunc(b *strings.Builder, fn *ir.Func, isVert bool) {
	params := make([]string, len(fn.Params))
	for i, p := range fn.Params {
		typStr := p.Type.HLSLName()
		if p.Type.Kind == types.Context {
			if isVert {
				typStr = "VertCtx3D"
			} else {
				typStr = "SurfCtx3D"
			}
		}
		if p.Type.Kind == types.Array && p.Type.Elem != nil {
			params[i] = fmt.Sprintf("%s %s[%d]", p.Type.Elem.HLSLName(), p.Name, p.Type.ArrayLen)
		} else {
			params[i] = typStr + " " + p.Name
		}
	}
	ret := "void"
	if fn.Return.Kind != types.Void && fn.Return.Kind != types.Unknown {
		ret = fn.Return.HLSLName()
	}
	fmt.Fprintf(b, "%s %s(%s) {\n", ret, fn.Name, strings.Join(params, ", "))
	emitStmts(b, fn.Body, "    ", isVert)
	b.WriteByte('}')
}

func emitStmts(b *strings.Builder, stmts []ir.Stmt, indent string, isVert bool) {
	for _, s := range stmts {
		emitStmt(b, s, indent, isVert)
	}
}

func emitStmt(b *strings.Builder, s ir.Stmt, indent string, isVert bool) {
	switch st := s.(type) {
	case *ir.BlockStmt:
		b.WriteString(indent + "{\n")
		emitStmts(b, st.Body, indent+"    ", isVert)
		b.WriteString(indent + "}\n")
	case *ir.VarStmt:
		if st.Type.Kind == types.Array && st.Type.Elem != nil {
			if st.Init == nil {
				fmt.Fprintf(b, "%s%s %s[%d];\n", indent, st.Type.Elem.HLSLName(), st.Name, st.Type.ArrayLen)
			} else {
				fmt.Fprintf(b, "%s%s %s[%d] = %s;\n", indent, st.Type.Elem.HLSLName(), st.Name, st.Type.ArrayLen, emitExpr(st.Init, isVert))
			}
		} else if st.Init == nil {
			tn := st.Type.HLSLName()
			fmt.Fprintf(b, "%s%s %s = (%s)0;\n", indent, tn, st.Name, tn)
		} else {
			fmt.Fprintf(b, "%s%s %s = %s;\n", indent, st.Type.HLSLName(), st.Name, emitExpr(st.Init, isVert))
		}
	case *ir.AssignStmt:
		fmt.Fprintf(b, "%s%s %s %s;\n", indent, emitExpr(st.Left, isVert), st.Op, emitExpr(st.Right, isVert))
	case *ir.IncDecStmt:
		fmt.Fprintf(b, "%s%s%s;\n", indent, emitExpr(st.X, isVert), st.Op)
	case *ir.IfStmt:
		fmt.Fprintf(b, "%sif (%s) {\n", indent, emitExpr(st.Cond, isVert))
		emitStmts(b, st.Then, indent+"    ", isVert)
		if len(st.Else) == 1 {
			if elseIf, ok := st.Else[0].(*ir.IfStmt); ok {
				var sub strings.Builder
				emitStmt(&sub, elseIf, indent, isVert)
				b.WriteString(indent + "} else " + strings.TrimLeft(sub.String(), "\t "))
				return
			}
		}
		if len(st.Else) > 0 {
			b.WriteString(indent + "} else {\n")
			emitStmts(b, st.Else, indent+"    ", isVert)
		}
		b.WriteString(indent + "}\n")
	case *ir.ForStmt:
		initStr, condStr, updStr := "", "", ""
		if st.Init != nil {
			initStr = strings.TrimSuffix(strings.TrimSpace(emitStmtInline(st.Init, isVert)), ";")
		}
		if st.Cond != nil {
			condStr = emitExpr(st.Cond, isVert)
		}
		if st.Update != nil {
			updStr = strings.TrimSuffix(strings.TrimSpace(emitStmtInline(st.Update, isVert)), ";")
		}
		fmt.Fprintf(b, "%sfor (%s; %s; %s) {\n", indent, initStr, condStr, updStr)
		emitStmts(b, st.Body, indent+"    ", isVert)
		b.WriteString(indent + "}\n")
	case *ir.WhileStmt:
		fmt.Fprintf(b, "%swhile (%s) {\n", indent, emitExpr(st.Cond, isVert))
		emitStmts(b, st.Body, indent+"    ", isVert)
		b.WriteString(indent + "}\n")
	case *ir.ReturnStmt:
		if st.Value == nil {
			b.WriteString(indent + "return;\n")
		} else {
			fmt.Fprintf(b, "%sreturn %s;\n", indent, emitExpr(st.Value, isVert))
		}
	case *ir.BreakStmt:
		b.WriteString(indent + "break;\n")
	case *ir.ContStmt:
		b.WriteString(indent + "continue;\n")
	case *ir.ExprStmt:
		if call, ok := st.Expr.(*ir.Call); ok && call.Callee == "discard" {
			b.WriteString(indent + "discard;\n")
			return
		}
		fmt.Fprintf(b, "%s%s;\n", indent, emitExpr(st.Expr, isVert))
	}
}

func emitStmtInline(s ir.Stmt, isVert bool) string {
	var b strings.Builder
	emitStmt(&b, s, "", isVert)
	return strings.TrimSuffix(b.String(), "\n")
}

func emitExpr(e ir.Expr, isVert bool) string {
	switch x := e.(type) {
	case *ir.LitFloat:
		return formatFloat(x.Val)
	case *ir.LitInt:
		return strconv.FormatInt(x.Val, 10)
	case *ir.LitBool:
		if x.Val {
			return "true"
		}
		return "false"
	case *ir.Ident:
		return x.Name
	case *ir.Unary:
		return "(" + x.Op + emitExpr(x.X, isVert) + ")"
	case *ir.Binary:
		lt, rt := x.Left.Type(), x.Right.Type()
		if x.Op == "*" && ((lt.IsMat() && (rt.IsMat() || rt.IsFloatVec())) || (lt.IsFloatVec() && rt.IsMat())) {
			return "mul(" + emitExpr(x.Left, isVert) + ", " + emitExpr(x.Right, isVert) + ")"
		}
		return "(" + emitExpr(x.Left, isVert) + " " + x.Op + " " + emitExpr(x.Right, isVert) + ")"
	case *ir.Swizzle:
		return emitExpr(x.X, isVert) + "." + x.Fields
	case *ir.Index:
		if x.X.Type().IsMat() {
			return "transpose(" + emitExpr(x.X, isVert) + ")[" + emitExpr(x.Index, isVert) + "]"
		}
		return emitExpr(x.X, isVert) + "[" + emitExpr(x.Index, isVert) + "]"
	case *ir.Cast:
		return "((" + x.Target.HLSLName() + ")(" + emitExpr(x.X, isVert) + "))"
	case *ir.Call:
		return emitCall(x, isVert)
	case *ir.ArrayLit:
		items := make([]string, len(x.Items))
		for i, it := range x.Items {
			items[i] = emitExpr(it, isVert)
		}
		return "{ " + strings.Join(items, ", ") + " }"
	}
	return ""
}

func emitCall(x *ir.Call, isVert bool) string {
	args := make([]string, len(x.Args))
	for i, a := range x.Args {
		args[i] = emitExpr(a, isVert)
	}
	if mapped, ok := mapSamplerCall(x.Callee, isVert); ok {
		return mapped + "(" + strings.Join(args, ", ") + ")"
	}
	switch x.Callee {
	case "vec2":
		return "float2(" + strings.Join(args, ", ") + ")"
	case "vec3":
		return "float3(" + strings.Join(args, ", ") + ")"
	case "vec4":
		return "float4(" + strings.Join(args, ", ") + ")"
	case "ivec2":
		return "int2(" + strings.Join(args, ", ") + ")"
	case "ivec3":
		return "int3(" + strings.Join(args, ", ") + ")"
	case "ivec4":
		return "int4(" + strings.Join(args, ", ") + ")"
	case "uvec2":
		return "uint2(" + strings.Join(args, ", ") + ")"
	case "uvec3":
		return "uint3(" + strings.Join(args, ", ") + ")"
	case "uvec4":
		return "uint4(" + strings.Join(args, ", ") + ")"
	case "mat2":
		return "transpose(float2x2(" + strings.Join(args, ", ") + "))"
	case "mat3":
		return "transpose(float3x3(" + strings.Join(args, ", ") + "))"
	case "mat4":
		return "transpose(float4x4(" + strings.Join(args, ", ") + "))"
	case "mix":
		return "lerp(" + strings.Join(args, ", ") + ")"
	case "fract":
		return "frac(" + strings.Join(args, ", ") + ")"
	case "inversesqrt":
		return "rsqrt(" + strings.Join(args, ", ") + ")"
	case "dfdx":
		return "ddx(" + strings.Join(args, ", ") + ")"
	case "dfdy":
		return "ddy(" + strings.Join(args, ", ") + ")"
	case "mod":
		return "_amMod(" + strings.Join(args, ", ") + ")"
	case "atan":
		if len(args) == 2 {
			return "atan2(" + strings.Join(args, ", ") + ")"
		}
		return "atan(" + strings.Join(args, ", ") + ")"
	case "discard":
		return "discard"
	}
	return x.Callee + "(" + strings.Join(args, ", ") + ")"
}

func mapSamplerCall(callee string, isVert bool) (string, bool) {
	if !strings.HasPrefix(callee, "image") || len(callee) < 7 {
		return "", false
	}
	d := callee[5]
	if d < '0' || d > '6' {
		return "", false
	}
	idx := string(d)
	suffix := callee[6:]
	switch suffix {
	case "Sample":
		if isVert {
			return "_amSampleTexVS_" + idx, true
		}
		return "_amSampleTexPS_" + idx, true
	case "SampleRaw":
		if isVert {
			return "_amSampleTexRawVS_" + idx, true
		}
		return "_amSampleTexRawPS_" + idx, true
	case "At":
		return "_amTexAt_" + idx, true
	case "Size":
		return "_amTexSize_" + idx, true
	}
	return "", false
}

func formatFloat(v float64) string {
	if math.IsNaN(v) || math.IsInf(v, 0) {
		return "0.0"
	}
	s := strconv.FormatFloat(v, 'g', -1, 64)
	if !strings.ContainsAny(s, ".eE") {
		s += ".0"
	}
	return s
}

// PackUniforms packs live captured ExtVals directly into a 16-byte aligned HLSL
// cbuffer byte slice with zero reflection and zero map allocations.
func PackUniforms(layout UniformLayout, resolve func(sourcePath string) (capture.ExtVal, bool)) []byte {
	if layout.TotalBytes <= 0 {
		return nil
	}
	buf := make([]byte, layout.TotalBytes)
	for _, sl := range layout.Slots {
		val, ok := resolve(sl.SourcePath)
		if !ok {
			continue
		}
		writeExtVal(buf, sl.ByteOffset, sl.Type, val)
	}
	return buf
}

func writeExtVal(buf []byte, off int, typ types.Type, v capture.ExtVal) {
	if v.Kind == capture.ExtComptime && v.Inner != nil {
		v = *v.Inner
	}
	putF32 := func(at int, f float32) {
		if at >= 0 && at+4 <= len(buf) {
			binary.LittleEndian.PutUint32(buf[at:], math.Float32bits(f))
		}
	}
	putU32 := func(at int, u uint32) {
		if at >= 0 && at+4 <= len(buf) {
			binary.LittleEndian.PutUint32(buf[at:], u)
		}
	}

	switch typ.Kind {
	case types.Float:
		if v.Kind == capture.ExtBool {
			if v.Bool {
				putF32(off, 1)
			} else {
				putF32(off, 0)
			}
		} else {
			putF32(off, float32(v.Num))
		}
	case types.Int:
		putU32(off, uint32(int32(v.Num)))
	case types.Uint:
		putU32(off, uint32(v.Num))
	case types.Bool:
		if v.Bool || v.Num != 0 {
			putU32(off, 1)
		}
	case types.Vec2, types.Vec3, types.Vec4:
		lanes := typ.Lanes()
		for i := 0; i < lanes && i < len(v.Floats); i++ {
			putF32(off+i*4, float32(v.Floats[i]))
		}
	case types.IVec2, types.IVec3, types.IVec4:
		lanes := typ.Lanes()
		for i := 0; i < lanes && i < len(v.Floats); i++ {
			putU32(off+i*4, uint32(int32(v.Floats[i])))
		}
	case types.UVec2, types.UVec3, types.UVec4:
		lanes := typ.Lanes()
		for i := 0; i < lanes && i < len(v.Floats); i++ {
			putU32(off+i*4, uint32(v.Floats[i]))
		}
	case types.Mat2, types.Mat3, types.Mat4:
		// column_major in HLSL cbuffer: each column starts on a 16-byte register boundary.
		dim := typ.Lanes()
		for col := 0; col < dim; col++ {
			for row := 0; row < dim; row++ {
				srcIdx := col*dim + row
				if srcIdx < len(v.Floats) {
					putF32(off+col*16+row*4, float32(v.Floats[srcIdx]))
				}
			}
		}
	case types.Array:
		if typ.Elem == nil {
			return
		}
		elemStride := 16
		switch typ.Elem.Kind {
		case types.Mat2:
			elemStride = 32
		case types.Mat3:
			elemStride = 48
		case types.Mat4:
			elemStride = 64
		}
		for i := 0; i < typ.ArrayLen && i < len(v.Items); i++ {
			writeExtVal(buf, off+i*elemStride, *typ.Elem, v.Items[i])
		}
	}
}
