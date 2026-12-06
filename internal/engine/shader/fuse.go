package shader

import (
	"bytes"
	"fmt"
	"go/ast"
	"go/parser"
	"go/printer"
	"go/token"
	"maps"
	"strconv"
	"strings"
	"sync"

	mygoshader "github.com/egoist/mygo/ui/shader"
)

// EffectEntryKind identifies the Kage effect entry function of a shader.
type EffectEntryKind uint8

const (
	EffectKindUnknown EffectEntryKind = iota
	EffectKindColor
	EffectKindLayer
	EffectKindDistortion
)

type parsedEffectInfo struct {
	kind     EffectEntryKind
	canFuse  bool
	uniforms map[string]struct{}
}

var (
	parsedEffectCache sync.Map
	fusedEffectCache  sync.Map
)

type fusedEffectEntry struct {
	shader      *mygoshader.Shader
	kageSrc     string
	uniformMaps []map[string]string
}

// InspectEffectSource returns a Kage shader's effect entry kind and fusibility.
func InspectEffectSource(kageSrc string) (EffectEntryKind, bool) {
	info := inspectEffectInfo(kageSrc)
	return info.kind, info.canFuse
}

func inspectEffectInfo(kageSrc string) parsedEffectInfo {
	if v, ok := parsedEffectCache.Load(kageSrc); ok {
		return v.(parsedEffectInfo)
	}
	info := parseEffectInfo(kageSrc)
	actual, _ := parsedEffectCache.LoadOrStore(kageSrc, info)
	return actual.(parsedEffectInfo)
}

func parseEffectInfo(kageSrc string) parsedEffectInfo {
	if kageSrc == "" || strings.Contains(kageSrc, "backdropSample") || strings.Contains(kageSrc, "backdropAt") ||
		strings.Contains(kageSrc, "image0") || strings.Contains(kageSrc, "image1") ||
		strings.Contains(kageSrc, "image2") || strings.Contains(kageSrc, "image3") {
		return parsedEffectInfo{}
	}
	fset := token.NewFileSet()
	file, err := parser.ParseFile(fset, "", kageSrc, 0)
	if err != nil {
		return parsedEffectInfo{}
	}
	info := parsedEffectInfo{uniforms: make(map[string]struct{})}
	for _, decl := range file.Decls {
		switch d := decl.(type) {
		case *ast.GenDecl:
			if d.Tok == token.VAR {
				for _, spec := range d.Specs {
					if vs, ok := spec.(*ast.ValueSpec); ok {
						for _, id := range vs.Names {
							info.uniforms[id.Name] = struct{}{}
						}
					}
				}
			}
		case *ast.FuncDecl:
			if d.Recv != nil {
				return parsedEffectInfo{}
			}
			switch d.Name.Name {
			case "ColorEffect":
				info.kind = EffectKindColor
			case "LayerEffect":
				info.kind = EffectKindLayer
			case "DistortionEffect":
				info.kind = EffectKindDistortion
			case "Fragment":
				return parsedEffectInfo{}
			}
		}
	}
	if info.kind != EffectKindUnknown {
		info.canFuse = true
	}
	return info
}

// FuseEffects compiles a base effect followed by one or more ColorEffects into a single Kage shader.
func FuseEffects(sources []string) (*mygoshader.Shader, []map[string]string, error) {
	if len(sources) < 2 {
		return nil, nil, fmt.Errorf("fuse: need at least 2 shaders")
	}
	cacheKey := strings.Join(sources, "\x00")
	if v, ok := fusedEffectCache.Load(cacheKey); ok {
		ent := v.(*fusedEffectEntry)
		return ent.shader, ent.uniformMaps, nil
	}

	kageSrc, uniformMaps, err := BuildFusedKage(sources)
	if err != nil {
		return nil, nil, err
	}
	sh, err := GetCachedDynamic(kageSrc)
	if err != nil {
		return nil, nil, err
	}
	ent := &fusedEffectEntry{shader: sh, kageSrc: kageSrc, uniformMaps: uniformMaps}
	actual, _ := fusedEffectCache.LoadOrStore(cacheKey, ent)
	ent = actual.(*fusedEffectEntry)
	return ent.shader, ent.uniformMaps, nil
}

// BuildFusedKage builds a single Kage shader source equivalent to applying sources in order.
func BuildFusedKage(sources []string) (string, []map[string]string, error) {
	if len(sources) < 2 {
		return "", nil, fmt.Errorf("fuse: need at least 2 sources")
	}

	var out strings.Builder
	out.WriteString("package main\n\n")

	uniformMaps := make([]map[string]string, len(sources))
	var baseKind EffectEntryKind
	entryNames := make([]string, len(sources))

	for idx, src := range sources {
		fset := token.NewFileSet()
		file, err := parser.ParseFile(fset, "", src, 0)
		if err != nil {
			return "", nil, fmt.Errorf("fuse stage %d parse: %w", idx, err)
		}
		prefix := "_s" + strconv.Itoa(idx) + "_"
		varPrefix := "S" + strconv.Itoa(idx) + "_"
		pkgDecls := make(map[string]string)
		uMap := make(map[string]string)

		var stageKind EffectEntryKind
		for _, decl := range file.Decls {
			switch d := decl.(type) {
			case *ast.GenDecl:
				if d.Tok != token.CONST && d.Tok != token.VAR {
					continue
				}
				for _, spec := range d.Specs {
					if vs, ok := spec.(*ast.ValueSpec); ok {
						for _, id := range vs.Names {
							renamed := prefix + id.Name
							if d.Tok == token.VAR {
								renamed = varPrefix + id.Name
								uMap[id.Name] = renamed
							}
							pkgDecls[id.Name] = renamed
						}
					}
				}
			case *ast.FuncDecl:
				if d.Recv != nil {
					return "", nil, fmt.Errorf("fuse stage %d: unexpected method", idx)
				}
				renamed := prefix + d.Name.Name
				pkgDecls[d.Name.Name] = renamed
				switch d.Name.Name {
				case "ColorEffect":
					stageKind = EffectKindColor
					entryNames[idx] = renamed
				case "LayerEffect":
					stageKind = EffectKindLayer
					entryNames[idx] = renamed
				case "DistortionEffect":
					stageKind = EffectKindDistortion
					entryNames[idx] = renamed
				}
			}
		}

		if idx == 0 {
			if stageKind == EffectKindUnknown {
				return "", nil, fmt.Errorf("fuse stage 0: unknown entry kind")
			}
			baseKind = stageKind
		} else if stageKind != EffectKindColor {
			return "", nil, fmt.Errorf("fuse stage %d: expected ColorEffect", idx)
		}

		renameFileDecls(file, pkgDecls)

		var buf bytes.Buffer
		for _, decl := range file.Decls {
			buf.Reset()
			if err := printer.Fprint(&buf, fset, decl); err != nil {
				return "", nil, fmt.Errorf("fuse stage %d print: %w", idx, err)
			}
			out.Write(buf.Bytes())
			out.WriteString("\n\n")
		}
		uniformMaps[idx] = uMap
	}

	switch baseKind {
	case EffectKindColor:
		out.WriteString("func ColorEffect(_amPos vec2, _amCol vec4) vec4 {\n")
		for _, fn := range entryNames {
			fmt.Fprintf(&out, "\t_amCol = %s(_amPos, _amCol)\n", fn)
		}
		out.WriteString("\treturn _amCol\n}\n")
	case EffectKindLayer:
		out.WriteString("func LayerEffect(_amPos vec2) vec4 {\n")
		fmt.Fprintf(&out, "\t_amCol := %s(_amPos)\n", entryNames[0])
		for _, fn := range entryNames[1:] {
			fmt.Fprintf(&out, "\t_amCol = %s(_amPos, _amCol)\n", fn)
		}
		out.WriteString("\treturn _amCol\n}\n")
	case EffectKindDistortion:
		out.WriteString("func LayerEffect(_amPos vec2) vec4 {\n")
		fmt.Fprintf(&out, "\t_amCol := layerSample(%s(_amPos))\n", entryNames[0])
		for _, fn := range entryNames[1:] {
			fmt.Fprintf(&out, "\t_amCol = %s(_amPos, _amCol)\n", fn)
		}
		out.WriteString("\treturn _amCol\n}\n")
	}

	return out.String(), uniformMaps, nil
}

func renameFileDecls(file *ast.File, pkgDecls map[string]string) {
	for _, decl := range file.Decls {
		switch d := decl.(type) {
		case *ast.GenDecl:
			for _, spec := range d.Specs {
				if vs, ok := spec.(*ast.ValueSpec); ok {
					for _, id := range vs.Names {
						if r, ok := pkgDecls[id.Name]; ok {
							id.Name = r
						}
					}
					for _, val := range vs.Values {
						renameExpr(val, pkgDecls, nil)
					}
				}
			}
		case *ast.FuncDecl:
			if r, ok := pkgDecls[d.Name.Name]; ok {
				d.Name.Name = r
			}
			shadow := make(map[string]bool)
			if d.Type.Params != nil {
				for _, f := range d.Type.Params.List {
					for _, id := range f.Names {
						shadow[id.Name] = true
					}
				}
			}
			if d.Type.Results != nil {
				for _, f := range d.Type.Results.List {
					for _, id := range f.Names {
						shadow[id.Name] = true
					}
				}
			}
			if d.Body != nil {
				renameBlock(d.Body, pkgDecls, shadow)
			}
		}
	}
}

func renameBlock(blk *ast.BlockStmt, pkgDecls map[string]string, parentShadow map[string]bool) {
	shadow := maps.Clone(parentShadow)
	if shadow == nil {
		shadow = make(map[string]bool)
	}
	for _, st := range blk.List {
		renameStmt(st, pkgDecls, shadow)
	}
}

func renameStmt(st ast.Stmt, pkgDecls map[string]string, shadow map[string]bool) {
	if st == nil {
		return
	}
	switch s := st.(type) {
	case *ast.BlockStmt:
		renameBlock(s, pkgDecls, shadow)
	case *ast.DeclStmt:
		if gd, ok := s.Decl.(*ast.GenDecl); ok {
			for _, spec := range gd.Specs {
				if vs, ok := spec.(*ast.ValueSpec); ok {
					for _, val := range vs.Values {
						renameExpr(val, pkgDecls, shadow)
					}
					for _, id := range vs.Names {
						shadow[id.Name] = true
					}
				}
			}
		}
	case *ast.AssignStmt:
		for _, rhs := range s.Rhs {
			renameExpr(rhs, pkgDecls, shadow)
		}
		if s.Tok == token.DEFINE {
			for _, lhs := range s.Lhs {
				if id, ok := lhs.(*ast.Ident); ok {
					shadow[id.Name] = true
				}
			}
		} else {
			for _, lhs := range s.Lhs {
				renameExpr(lhs, pkgDecls, shadow)
			}
		}
	case *ast.ExprStmt:
		renameExpr(s.X, pkgDecls, shadow)
	case *ast.IncDecStmt:
		renameExpr(s.X, pkgDecls, shadow)
	case *ast.ReturnStmt:
		for _, r := range s.Results {
			renameExpr(r, pkgDecls, shadow)
		}
	case *ast.IfStmt:
		inner := maps.Clone(shadow)
		renameStmt(s.Init, pkgDecls, inner)
		renameExpr(s.Cond, pkgDecls, inner)
		renameBlock(s.Body, pkgDecls, inner)
		if s.Else != nil {
			renameStmt(s.Else, pkgDecls, inner)
		}
	case *ast.ForStmt:
		inner := maps.Clone(shadow)
		renameStmt(s.Init, pkgDecls, inner)
		renameExpr(s.Cond, pkgDecls, inner)
		renameStmt(s.Post, pkgDecls, inner)
		renameBlock(s.Body, pkgDecls, inner)
	case *ast.SwitchStmt:
		inner := maps.Clone(shadow)
		renameStmt(s.Init, pkgDecls, inner)
		renameExpr(s.Tag, pkgDecls, inner)
		renameBlock(s.Body, pkgDecls, inner)
	case *ast.CaseClause:
		for _, e := range s.List {
			renameExpr(e, pkgDecls, shadow)
		}
		inner := maps.Clone(shadow)
		for _, b := range s.Body {
			renameStmt(b, pkgDecls, inner)
		}
	}
}

func renameExpr(expr ast.Expr, pkgDecls map[string]string, shadow map[string]bool) {
	if expr == nil {
		return
	}
	switch e := expr.(type) {
	case *ast.Ident:
		if !shadow[e.Name] {
			if r, ok := pkgDecls[e.Name]; ok {
				e.Name = r
			}
		}
	case *ast.BinaryExpr:
		renameExpr(e.X, pkgDecls, shadow)
		renameExpr(e.Y, pkgDecls, shadow)
	case *ast.UnaryExpr:
		renameExpr(e.X, pkgDecls, shadow)
	case *ast.ParenExpr:
		renameExpr(e.X, pkgDecls, shadow)
	case *ast.CallExpr:
		renameExpr(e.Fun, pkgDecls, shadow)
		for _, a := range e.Args {
			renameExpr(a, pkgDecls, shadow)
		}
	case *ast.SelectorExpr:
		renameExpr(e.X, pkgDecls, shadow)
	case *ast.IndexExpr:
		renameExpr(e.X, pkgDecls, shadow)
		renameExpr(e.Index, pkgDecls, shadow)
	case *ast.CompositeLit:
		for _, elt := range e.Elts {
			renameExpr(elt, pkgDecls, shadow)
		}
	case *ast.KeyValueExpr:
		renameExpr(e.Key, pkgDecls, shadow)
		renameExpr(e.Value, pkgDecls, shadow)
	}
}
