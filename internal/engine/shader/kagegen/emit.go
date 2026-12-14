// Package kagegen emits portable Kage shader source from validated ir.Module
// trees and caches compiled MyGo GPU shaders (analogous to cmd/compile/internal/ssagen).
package kagegen

import (
	"fmt"
	"math"
	"strconv"
	"strings"

	"github.com/AnonTokyoLabs/AnonMotion/internal/adt"
	"github.com/AnonTokyoLabs/AnonMotion/internal/engine/shader/ir"
	"github.com/AnonTokyoLabs/AnonMotion/internal/engine/shader/types"
	hkshader "github.com/AnonTokyoLabs/haruhikage/shader"
)

var compiledCache adt.SyncMap[string, *hkshader.Shader]

// Compile compiles a Kage shader source string once and caches the resulting *hkshader.Shader.
func Compile(kageSrc string) (*hkshader.Shader, error) {
	if sh, ok := compiledCache.Load(kageSrc); ok {
		return sh, nil
	}
	sh, err := hkshader.Compile(kageSrc)
	if err != nil {
		return nil, fmt.Errorf("effects: compile shader: %w", err)
	}
	actual, _ := compiledCache.LoadOrStore(kageSrc, sh)
	return actual, nil
}

// Emit prints a validated *ir.Module into Kage shader source code.
func Emit(mod *ir.Module) string {
	var b strings.Builder
	b.WriteString("package main\n\n")

	if len(mod.Consts) > 0 {
		for _, c := range mod.Consts {
			fmt.Fprintf(&b, "const %s = %s\n", c.Name, c.Literal)
		}
		b.WriteByte('\n')
	}
	if len(mod.Uniforms) > 0 {
		for _, u := range mod.Uniforms {
			fmt.Fprintf(&b, "var %s %s\n", u.Name, u.Type.KageName())
		}
		b.WriteByte('\n')
	}
	for _, h := range mod.Helpers {
		emitFunc(&b, h)
		b.WriteString("\n\n")
	}
	if mod.Entry != nil {
		emitFunc(&b, mod.Entry)
		b.WriteByte('\n')
	}
	return b.String()
}

func emitFunc(b *strings.Builder, fn *ir.Func) {
	params := make([]string, len(fn.Params))
	for i, p := range fn.Params {
		params[i] = p.Name + " " + p.Type.KageName()
	}
	ret := ""
	if fn.Return.Kind != types.Void && fn.Return.Kind != types.Unknown {
		ret = " " + fn.Return.KageName()
	}
	fmt.Fprintf(b, "func %s(%s)%s {\n", fn.Name, strings.Join(params, ", "), ret)
	emitStmts(b, fn.Body, "\t")
	b.WriteByte('}')
}

func emitStmts(b *strings.Builder, stmts []ir.Stmt, indent string) {
	for _, s := range stmts {
		emitStmt(b, s, indent)
	}
}

func emitStmt(b *strings.Builder, s ir.Stmt, indent string) {
	switch st := s.(type) {
	case *ir.BlockStmt:
		b.WriteString(indent + "{\n")
		emitStmts(b, st.Body, indent+"\t")
		b.WriteString(indent + "}\n")
	case *ir.VarStmt:
		if st.Init == nil {
			fmt.Fprintf(b, "%svar %s %s\n", indent, st.Name, st.Type.KageName())
		} else {
			fmt.Fprintf(b, "%s%s := %s\n", indent, st.Name, emitExpr(st.Init))
		}
	case *ir.AssignStmt:
		fmt.Fprintf(b, "%s%s %s %s\n", indent, emitExpr(st.Left), st.Op, emitExpr(st.Right))
	case *ir.IncDecStmt:
		fmt.Fprintf(b, "%s%s%s\n", indent, emitExpr(st.X), st.Op)
	case *ir.IfStmt:
		fmt.Fprintf(b, "%sif %s {\n", indent, emitExpr(st.Cond))
		emitStmts(b, st.Then, indent+"\t")
		if len(st.Else) == 1 {
			if elseIf, ok := st.Else[0].(*ir.IfStmt); ok {
				var sub strings.Builder
				emitStmt(&sub, elseIf, indent)
				b.WriteString(indent + "} else " + strings.TrimLeft(sub.String(), "\t "))
				return
			}
		}
		if len(st.Else) > 0 {
			b.WriteString(indent + "} else {\n")
			emitStmts(b, st.Else, indent+"\t")
		}
		b.WriteString(indent + "}\n")
	case *ir.ForStmt:
		initStr, condStr, updStr := "", "", ""
		if st.Init != nil {
			initStr = strings.TrimSpace(emitStmtInline(st.Init))
		}
		if st.Cond != nil {
			condStr = emitExpr(st.Cond)
		}
		if st.Update != nil {
			updStr = strings.TrimSpace(emitStmtInline(st.Update))
		}
		fmt.Fprintf(b, "%sfor %s; %s; %s {\n", indent, initStr, condStr, updStr)
		emitStmts(b, st.Body, indent+"\t")
		b.WriteString(indent + "}\n")
	case *ir.WhileStmt:
		fmt.Fprintf(b, "%sfor %s {\n", indent, emitExpr(st.Cond))
		emitStmts(b, st.Body, indent+"\t")
		b.WriteString(indent + "}\n")
	case *ir.ReturnStmt:
		if st.Value == nil {
			b.WriteString(indent + "return\n")
		} else {
			fmt.Fprintf(b, "%sreturn %s\n", indent, emitExpr(st.Value))
		}
	case *ir.BreakStmt:
		b.WriteString(indent + "break\n")
	case *ir.ContStmt:
		b.WriteString(indent + "continue\n")
	case *ir.ExprStmt:
		fmt.Fprintf(b, "%s%s\n", indent, emitExpr(st.Expr))
	}
}

func emitStmtInline(s ir.Stmt) string {
	var b strings.Builder
	emitStmt(&b, s, "")
	return strings.TrimSuffix(b.String(), "\n")
}

func emitExpr(e ir.Expr) string {
	switch x := e.(type) {
	case *ir.LitFloat:
		return FormatFloat(x.Val)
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
		return "(" + x.Op + emitExpr(x.X) + ")"
	case *ir.Binary:
		return "(" + emitExpr(x.Left) + " " + x.Op + " " + emitExpr(x.Right) + ")"
	case *ir.Swizzle:
		return emitExpr(x.X) + "." + x.Fields
	case *ir.Index:
		return emitExpr(x.X) + "[" + emitExpr(x.Index) + "]"
	case *ir.Cast:
		return x.Target.KageName() + "(" + emitExpr(x.X) + ")"
	case *ir.Call:
		if x.Callee == "saturate" && len(x.Args) == 1 {
			a := emitExpr(x.Args[0])
			t := x.Args[0].Type()
			if t.IsFloatVec() {
				zeros := strings.TrimSuffix(strings.Repeat("0.0, ", t.Lanes()), ", ")
				ones := strings.TrimSuffix(strings.Repeat("1.0, ", t.Lanes()), ", ")
				kn := t.KageName()
				return fmt.Sprintf("clamp(%s, %s(%s), %s(%s))", a, kn, zeros, kn, ones)
			}
			return fmt.Sprintf("clamp(%s, 0.0, 1.0)", a)
		}
		args := make([]string, len(x.Args))
		for i, a := range x.Args {
			args[i] = emitExpr(a)
		}
		return x.Callee + "(" + strings.Join(args, ", ") + ")"
	case *ir.ArrayLit:
		items := make([]string, len(x.Items))
		for i, it := range x.Items {
			items[i] = emitExpr(it)
		}
		return fmt.Sprintf("[%d]%s{%s}", len(items), x.Elem.KageName(), strings.Join(items, ", "))
	}
	return ""
}

// FormatFloat formats a finite float64 as a Kage float literal (always containing '.' or exponent).
func FormatFloat(v float64) string {
	if math.IsNaN(v) || math.IsInf(v, 0) {
		return "0.0"
	}
	s := strconv.FormatFloat(v, 'g', -1, 64)
	if !strings.ContainsAny(s, ".eE") {
		s += ".0"
	}
	return s
}
