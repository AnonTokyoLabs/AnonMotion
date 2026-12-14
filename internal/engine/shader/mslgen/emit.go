// Package mslgen emits Apple Metal Shading Language (MSL 2.0+) sub-functions
// and 16-byte register-aligned uniform unpackers from validated Material3D
// ir.Module trees, sharing the exact hlslgen.UniformLayout byte layout.
package mslgen

import (
	"fmt"
	"math"
	"strconv"
	"strings"

	"github.com/AnonTokyoLabs/AnonMotion/internal/engine/shader/hlslgen"
	"github.com/AnonTokyoLabs/AnonMotion/internal/engine/shader/ir"
	"github.com/AnonTokyoLabs/AnonMotion/internal/engine/shader/types"
)

// EmittedMaterial3D holds the MSL snippets for a custom 3D material shader.
type EmittedMaterial3D struct {
	MSLUniforms string
	MSLDisplace string
	MSLSurface  string
}

type emitter struct {
	isVert     bool
	uniforms   map[string]bool
	helpers    map[string]bool
	locals     map[string]bool
	envParams  string
	envArgs    string
}

// EmitMaterial3D prints a validated Material3D *ir.Module into MSL snippets
// whose uniform unpacker reads the exact same packed byte layout as hlslgen.
func EmitMaterial3D(mod *ir.Module, layout hlslgen.UniformLayout) EmittedMaterial3D {
	uniformSet := make(map[string]bool, len(layout.Slots))
	for _, sl := range layout.Slots {
		uniformSet[sl.Name] = true
	}

	uSrc := emitUniformUnpacker(layout)

	var dispBuf strings.Builder
	if mod.Displace != nil {
		dispHelpers := make(map[string]bool, len(mod.DisplaceHelpers))
		for _, h := range mod.DisplaceHelpers {
			dispHelpers[h.Name] = true
		}
		e := &emitter{
			isVert:    true,
			uniforms:  uniformSet,
			helpers:   dispHelpers,
			envParams: "_AM_VS_PARAMS",
			envArgs:   "_AM_VS_ARGS",
		}
		for _, h := range mod.DisplaceHelpers {
			e.emitFunc(&dispBuf, h)
			dispBuf.WriteString("\n\n")
		}
		e.emitFunc(&dispBuf, mod.Displace)
		dispBuf.WriteByte('\n')
	}

	var surfBuf strings.Builder
	if mod.Surface != nil {
		surfHelpers := make(map[string]bool, len(mod.SurfaceHelpers))
		for _, h := range mod.SurfaceHelpers {
			surfHelpers[h.Name] = true
		}
		e := &emitter{
			isVert:    false,
			uniforms:  uniformSet,
			helpers:   surfHelpers,
			envParams: "_AM_PS_PARAMS",
			envArgs:   "_AM_PS_ARGS",
		}
		for _, h := range mod.SurfaceHelpers {
			e.emitFunc(&surfBuf, h)
			surfBuf.WriteString("\n\n")
		}
		e.emitFunc(&surfBuf, mod.Surface)
		surfBuf.WriteByte('\n')
	}

	return EmittedMaterial3D{
		MSLUniforms: uSrc,
		MSLDisplace: dispBuf.String(),
		MSLSurface:  surfBuf.String(),
	}
}

func emitUniformUnpacker(layout hlslgen.UniformLayout) string {
	if len(layout.Slots) == 0 {
		return ""
	}
	var b strings.Builder
	b.WriteString("struct _AmUserU {\n")
	for _, sl := range layout.Slots {
		safeName := mslSafeIdent(sl.Name)
		if sl.Type.Kind == types.Array && sl.Type.Elem != nil {
			fmt.Fprintf(&b, "    %s %s[%d];\n", sl.Type.Elem.HLSLName(), safeName, max(sl.Type.ArrayLen, 1))
		} else {
			fmt.Fprintf(&b, "    %s %s;\n", sl.Type.HLSLName(), safeName)
		}
	}
	b.WriteString("};\n\n")
	b.WriteString("inline _AmUserU _amLoadUserU(constant float4* _amURegs) {\n")
	b.WriteString("    _AmUserU u;\n")
	for _, sl := range layout.Slots {
		dw := sl.ByteOffset / 4
		reg := dw / 4
		rem := dw % 4
		emitSlotLoad(&b, "u."+mslSafeIdent(sl.Name), sl.Type, reg, rem)
	}
	b.WriteString("    return u;\n")
	b.WriteString("}\n")
	return b.String()
}

func emitSlotLoad(b *strings.Builder, dst string, t types.Type, reg, rem int) {
	const comps = "xyzw"
	switch t.Kind {
	case types.Float:
		fmt.Fprintf(b, "    %s = _amURegs[%d].%c;\n", dst, reg, comps[rem])
	case types.Int:
		fmt.Fprintf(b, "    %s = as_type<int>(_amURegs[%d].%c);\n", dst, reg, comps[rem])
	case types.Uint:
		fmt.Fprintf(b, "    %s = as_type<uint>(_amURegs[%d].%c);\n", dst, reg, comps[rem])
	case types.Bool:
		fmt.Fprintf(b, "    %s = (as_type<uint>(_amURegs[%d].%c) != 0u);\n", dst, reg, comps[rem])
	case types.Vec2:
		fmt.Fprintf(b, "    %s = _amURegs[%d].%s;\n", dst, reg, comps[rem:rem+2])
	case types.Vec3:
		fmt.Fprintf(b, "    %s = _amURegs[%d].%s;\n", dst, reg, comps[rem:rem+3])
	case types.Vec4:
		fmt.Fprintf(b, "    %s = _amURegs[%d];\n", dst, reg)
	case types.IVec2:
		fmt.Fprintf(b, "    %s = as_type<int2>(_amURegs[%d].%s);\n", dst, reg, comps[rem:rem+2])
	case types.IVec3:
		fmt.Fprintf(b, "    %s = as_type<int3>(_amURegs[%d].%s);\n", dst, reg, comps[rem:rem+3])
	case types.IVec4:
		fmt.Fprintf(b, "    %s = as_type<int4>(_amURegs[%d]);\n", dst, reg)
	case types.UVec2:
		fmt.Fprintf(b, "    %s = as_type<uint2>(_amURegs[%d].%s);\n", dst, reg, comps[rem:rem+2])
	case types.UVec3:
		fmt.Fprintf(b, "    %s = as_type<uint3>(_amURegs[%d].%s);\n", dst, reg, comps[rem:rem+3])
	case types.UVec4:
		fmt.Fprintf(b, "    %s = as_type<uint4>(_amURegs[%d]);\n", dst, reg)
	case types.Mat2:
		fmt.Fprintf(b, "    %s = float2x2(_amURegs[%d].xy, _amURegs[%d].xy);\n", dst, reg, reg+1)
	case types.Mat3:
		fmt.Fprintf(b, "    %s = float3x3(_amURegs[%d].xyz, _amURegs[%d].xyz, _amURegs[%d].xyz);\n", dst, reg, reg+1, reg+2)
	case types.Mat4:
		fmt.Fprintf(b, "    %s = float4x4(_amURegs[%d], _amURegs[%d], _amURegs[%d], _amURegs[%d]);\n", dst, reg, reg+1, reg+2, reg+3)
	case types.Array:
		if t.Elem == nil {
			return
		}
		elemRegs := 1
		switch t.Elem.Kind {
		case types.Mat2:
			elemRegs = 2
		case types.Mat3:
			elemRegs = 3
		case types.Mat4:
			elemRegs = 4
		}
		n := max(t.ArrayLen, 1)
		for i := range n {
			emitSlotLoad(b, fmt.Sprintf("%s[%d]", dst, i), *t.Elem, reg+i*elemRegs, 0)
		}
	}
}

func (e *emitter) emitFunc(b *strings.Builder, fn *ir.Func) {
	e.locals = make(map[string]bool, len(fn.Params)+8)
	params := make([]string, 0, len(fn.Params)+1)
	params = append(params, e.envParams)
	for _, p := range fn.Params {
		e.locals[p.Name] = true
		safeName := mslSafeIdent(p.Name)
		typStr := p.Type.HLSLName()
		if p.Type.Kind == types.Context {
			if e.isVert {
				typStr = "VertCtx3D"
			} else {
				typStr = "SurfCtx3D"
			}
		}
		if p.Type.Kind == types.Array && p.Type.Elem != nil {
			params = append(params, fmt.Sprintf("thread %s %s[%d]", p.Type.Elem.HLSLName(), safeName, p.Type.ArrayLen))
		} else {
			params = append(params, typStr+" "+safeName)
		}
	}
	ret := "void"
	if fn.Return.Kind != types.Void && fn.Return.Kind != types.Unknown {
		ret = fn.Return.HLSLName()
	}
	fmt.Fprintf(b, "inline %s %s(%s) {\n", ret, mslSafeIdent(fn.Name), strings.Join(params, ", "))
	e.emitStmts(b, fn.Body, "    ")
	b.WriteByte('}')
}

func (e *emitter) emitStmts(b *strings.Builder, stmts []ir.Stmt, indent string) {
	for _, s := range stmts {
		e.emitStmt(b, s, indent)
	}
}

func (e *emitter) emitStmt(b *strings.Builder, s ir.Stmt, indent string) {
	switch st := s.(type) {
	case *ir.BlockStmt:
		b.WriteString(indent + "{\n")
		e.emitStmts(b, st.Body, indent+"    ")
		b.WriteString(indent + "}\n")
	case *ir.VarStmt:
		e.locals[st.Name] = true
		safeName := mslSafeIdent(st.Name)
		if st.Type.Kind == types.Array && st.Type.Elem != nil {
			if st.Init == nil {
				fmt.Fprintf(b, "%s%s %s[%d] = {};\n", indent, st.Type.Elem.HLSLName(), safeName, st.Type.ArrayLen)
			} else {
				fmt.Fprintf(b, "%s%s %s[%d] = %s;\n", indent, st.Type.Elem.HLSLName(), safeName, st.Type.ArrayLen, e.emitExpr(st.Init))
			}
		} else if st.Init == nil {
			tn := st.Type.HLSLName()
			fmt.Fprintf(b, "%s%s %s = %s(0);\n", indent, tn, safeName, tn)
		} else {
			fmt.Fprintf(b, "%s%s %s = %s;\n", indent, st.Type.HLSLName(), safeName, e.emitExpr(st.Init))
		}
	case *ir.AssignStmt:
		fmt.Fprintf(b, "%s%s %s %s;\n", indent, e.emitExpr(st.Left), st.Op, e.emitExpr(st.Right))
	case *ir.IncDecStmt:
		fmt.Fprintf(b, "%s%s%s;\n", indent, e.emitExpr(st.X), st.Op)
	case *ir.IfStmt:
		fmt.Fprintf(b, "%sif (%s) {\n", indent, e.emitExpr(st.Cond))
		e.emitStmts(b, st.Then, indent+"    ")
		if len(st.Else) == 1 {
			if elseIf, ok := st.Else[0].(*ir.IfStmt); ok {
				var sub strings.Builder
				e.emitStmt(&sub, elseIf, indent)
				b.WriteString(indent + "} else " + strings.TrimLeft(sub.String(), "\t "))
				return
			}
		}
		if len(st.Else) > 0 {
			b.WriteString(indent + "} else {\n")
			e.emitStmts(b, st.Else, indent+"    ")
		}
		b.WriteString(indent + "}\n")
	case *ir.ForStmt:
		initStr, condStr, updStr := "", "", ""
		if st.Init != nil {
			initStr = strings.TrimSuffix(strings.TrimSpace(e.emitStmtInline(st.Init)), ";")
		}
		if st.Cond != nil {
			condStr = e.emitExpr(st.Cond)
		}
		if st.Update != nil {
			updStr = strings.TrimSuffix(strings.TrimSpace(e.emitStmtInline(st.Update)), ";")
		}
		fmt.Fprintf(b, "%sfor (%s; %s; %s) {\n", indent, initStr, condStr, updStr)
		e.emitStmts(b, st.Body, indent+"    ")
		b.WriteString(indent + "}\n")
	case *ir.WhileStmt:
		fmt.Fprintf(b, "%swhile (%s) {\n", indent, e.emitExpr(st.Cond))
		e.emitStmts(b, st.Body, indent+"    ")
		b.WriteString(indent + "}\n")
	case *ir.ReturnStmt:
		if st.Value == nil {
			b.WriteString(indent + "return;\n")
		} else {
			fmt.Fprintf(b, "%sreturn %s;\n", indent, e.emitExpr(st.Value))
		}
	case *ir.BreakStmt:
		b.WriteString(indent + "break;\n")
	case *ir.ContStmt:
		b.WriteString(indent + "continue;\n")
	case *ir.ExprStmt:
		if call, ok := st.Expr.(*ir.Call); ok && call.Callee == "discard" {
			b.WriteString(indent + "discard_fragment();\n")
			return
		}
		fmt.Fprintf(b, "%s%s;\n", indent, e.emitExpr(st.Expr))
	}
}

func (e *emitter) emitStmtInline(s ir.Stmt) string {
	var b strings.Builder
	e.emitStmt(&b, s, "")
	return strings.TrimSuffix(b.String(), "\n")
}

func (e *emitter) emitExpr(ex ir.Expr) string {
	switch x := ex.(type) {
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
		if e.uniforms[x.Name] && !e.locals[x.Name] {
			return "_u." + mslSafeIdent(x.Name)
		}
		return mslSafeIdent(x.Name)
	case *ir.Unary:
		return "(" + x.Op + e.emitExpr(x.X) + ")"
	case *ir.Binary:
		if x.Left.Type().IsVec() && x.Right.Type().IsVec() {
			if x.Op == "==" {
				return "all(" + e.emitExpr(x.Left) + " == " + e.emitExpr(x.Right) + ")"
			}
			if x.Op == "!=" {
				return "any(" + e.emitExpr(x.Left) + " != " + e.emitExpr(x.Right) + ")"
			}
		}
		// MSL supports native * for matrix-matrix, matrix-vector, and vector-matrix products.
		return "(" + e.emitExpr(x.Left) + " " + x.Op + " " + e.emitExpr(x.Right) + ")"
	case *ir.Swizzle:
		return e.emitExpr(x.X) + "." + x.Fields
	case *ir.Index:
		// MSL floatNxN is natively column-major, so m[col] indexes column col directly.
		return e.emitExpr(x.X) + "[" + e.emitExpr(x.Index) + "]"
	case *ir.Cast:
		return x.Target.HLSLName() + "(" + e.emitExpr(x.X) + ")"
	case *ir.Call:
		return e.emitCall(x)
	case *ir.ArrayLit:
		items := make([]string, len(x.Items))
		for i, it := range x.Items {
			items[i] = e.emitExpr(it)
		}
		return "{ " + strings.Join(items, ", ") + " }"
	}
	return ""
}

func (e *emitter) emitCall(x *ir.Call) string {
	args := make([]string, len(x.Args))
	for i, a := range x.Args {
		args[i] = e.emitExpr(a)
	}
	if mapped, ok := mapSamplerCall(x.Callee, e.isVert); ok {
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
		return emitMatCtor(2, args)
	case "mat3":
		return emitMatCtor(3, args)
	case "mat4":
		return emitMatCtor(4, args)
	case "mix":
		return "_amMix(" + strings.Join(args, ", ") + ")"
	case "pow":
		return "_amPow(" + strings.Join(args, ", ") + ")"
	case "min":
		return "_amMin(" + strings.Join(args, ", ") + ")"
	case "max":
		return "_amMax(" + strings.Join(args, ", ") + ")"
	case "step":
		return "_amStep(" + strings.Join(args, ", ") + ")"
	case "smoothstep":
		return "_amSmoothstep(" + strings.Join(args, ", ") + ")"
	case "clamp":
		return "_amClamp(" + strings.Join(args, ", ") + ")"
	case "mod":
		return "_amMod(" + strings.Join(args, ", ") + ")"
	case "fract":
		return "fract(" + strings.Join(args, ", ") + ")"
	case "inversesqrt":
		return "rsqrt(" + strings.Join(args, ", ") + ")"
	case "dfdx":
		return "dfdx(" + strings.Join(args, ", ") + ")"
	case "dfdy":
		return "dfdy(" + strings.Join(args, ", ") + ")"
	case "atan":
		if len(args) == 2 {
			return "atan2(" + strings.Join(args, ", ") + ")"
		}
		return "atan(" + strings.Join(args, ", ") + ")"
	case "evalEnvDiffuse":
		return "_amEnvDiffuse(" + strings.Join(args, ", ") + ")"
	case "evalEnvSpecular":
		return "_amEnvSpecular(" + strings.Join(args, ", ") + ")"
	case "discard":
		return "discard_fragment()"
	}
	if e.helpers[x.Callee] {
		safeCallee := mslSafeIdent(x.Callee)
		if len(args) == 0 {
			return safeCallee + "(" + e.envArgs + ")"
		}
		return safeCallee + "(" + e.envArgs + ", " + strings.Join(args, ", ") + ")"
	}
	return x.Callee + "(" + strings.Join(args, ", ") + ")"
}

// emitMatCtor converts column-major scalar or column-vector matrix constructors
// into valid MSL floatNxN(...) constructors (MSL requires column vectors rather
// than N*N flat scalar arguments).
func emitMatCtor(dim int, args []string) string {
	matType := fmt.Sprintf("float%dx%d", dim, dim)
	if len(args) == dim*dim {
		vecType := fmt.Sprintf("float%d", dim)
		cols := make([]string, dim)
		for c := range dim {
			cols[c] = vecType + "(" + strings.Join(args[c*dim:(c+1)*dim], ", ") + ")"
		}
		return matType + "(" + strings.Join(cols, ", ") + ")"
	}
	return matType + "(" + strings.Join(args, ", ") + ")"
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
		return "0.0f"
	}
	s := strconv.FormatFloat(v, 'g', -1, 64)
	if !strings.ContainsAny(s, ".eE") {
		s += ".0"
	}
	return s + "f"
}

var mslReserved = map[string]bool{
	"device": true, "constant": true, "thread": true, "threadgroup": true,
	"kernel": true, "vertex": true, "fragment": true, "metal": true,
	"using": true, "template": true, "typename": true, "operator": true,
	"this": true, "new": true, "delete": true, "nullptr": true,
	"constexpr": true, "private": true, "public": true, "protected": true,
	"virtual": true, "decltype": true, "alignas": true, "alignof": true,
}

func mslSafeIdent(name string) string {
	if mslReserved[name] {
		return "_m_" + name
	}
	return name
}
