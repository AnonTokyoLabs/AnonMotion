package shader

import (
	"fmt"
	"maps"
	"strings"
	"sync"

	mygoshader "github.com/egoist/mygo/ui/shader"
)

var dynamicEffectCache sync.Map // map[string]*mygoshader.Shader

// GetCachedDynamic compiles a Kage shader source string once and caches it.
func GetCachedDynamic(kageSrc string) (*mygoshader.Shader, error) {
	if v, ok := dynamicEffectCache.Load(kageSrc); ok {
		return v.(*mygoshader.Shader), nil
	}
	sh, err := mygoshader.Compile(kageSrc)
	if err != nil {
		return nil, fmt.Errorf("effects: compile shader: %w", err)
	}
	actual, _ := dynamicEffectCache.LoadOrStore(kageSrc, sh)
	return actual.(*mygoshader.Shader), nil
}

type NamedType struct{ Name, Type string }
type ConstDef struct {
	Name  string
	Value any
}
type HelperDef struct {
	Name, Returns, Source string
	Params                []NamedType
}
type Spec struct {
	EntryKind   string // "Fragment" | "ColorEffect" | "DistortionEffect" | "LayerEffect"
	EntrySource string
	Uniforms    []NamedType
	Consts      []ConstDef
	Helpers     []HelperDef
}

// 1. Lexer
type tsTokKind uint8

const (
	tokEOF tsTokKind = iota
	tokNum
	tokID
	tokOp
	tokPunc
)

type tsTok struct {
	kind  tsTokKind
	val   string
	isInt bool
}

var tsMultiOps = map[string]bool{
	"===": true, "!==": true, "<=": true, ">=": true, "==": true, "!=": true,
	"&&": true, "||": true, "+=": true, "-=": true, "*=": true, "/=": true, "%=": true,
	"++": true, "--": true, "=>": true, "**": true, "<<": true, ">>": true,
}

func scanDigits(src string, i int) int {
	for i < len(src) && src[i] >= '0' && src[i] <= '9' {
		i++
	}
	return i
}

func tsTokenize(src string) ([]tsTok, error) {
	var out []tsTok
	for i, n := 0, len(src); i < n; {
		ch := src[i]
		if ch <= ' ' {
			i++
			continue
		}
		if next, ok := skipComment(src, i); ok {
			i = next
			continue
		}
		if (ch >= '0' && ch <= '9') || (ch == '.' && i+1 < n && src[i+1] >= '0' && src[i+1] <= '9') {
			start, isFloat := i, ch == '.'
			if ch == '0' && i+1 < n && (src[i+1] == 'x' || src[i+1] == 'X') {
				for i += 2; i < n && isHexDigit(src[i]); i++ {
				}
				out = append(out, tsTok{kind: tokNum, val: src[start:i], isInt: true})
				continue
			}
			i = scanDigits(src, i)
			if i < n && src[i] == '.' {
				isFloat = true
				i = scanDigits(src, i+1)
			}
			if i < n && (src[i] == 'e' || src[i] == 'E') {
				isFloat = true
				i++
				if i < n && (src[i] == '+' || src[i] == '-') {
					i++
				}
				i = scanDigits(src, i)
			}
			raw := src[start:i]
			if strings.HasPrefix(raw, ".") {
				raw = "0" + raw
			}
			if strings.HasSuffix(raw, ".") {
				raw += "0"
			}
			out = append(out, tsTok{kind: tokNum, val: raw, isInt: !isFloat})
			continue
		}
		if isIdentStart(ch) {
			end := scanIdent(src, i+1)
			out = append(out, tsTok{kind: tokID, val: src[i:end]})
			i = end
			continue
		}
		if i+3 <= n && tsMultiOps[src[i:i+3]] {
			out = append(out, tsTok{kind: tokOp, val: src[i : i+3]})
			i += 3
			continue
		}
		if i+2 <= n && tsMultiOps[src[i:i+2]] {
			out = append(out, tsTok{kind: tokOp, val: src[i : i+2]})
			i += 2
			continue
		}
		if strings.IndexByte("(){}[],;:?.", ch) >= 0 {
			out = append(out, tsTok{kind: tokPunc, val: src[i : i+1]})
			i++
			continue
		}
		if strings.IndexByte("+-*/%<>!&|^~=", ch) >= 0 {
			out = append(out, tsTok{kind: tokOp, val: src[i : i+1]})
			i++
			continue
		}
		return nil, fmt.Errorf("anonmotion/shader: unexpected character %q near %q", ch, src[max(0, i-10):min(n, i+20)])
	}
	return append(out, tsTok{kind: tokEOF}), nil
}

// 2. AST & Parser
type tsExprKind uint8

const (
	exNum tsExprKind = iota
	exBool
	exID
	exUnary
	exBin
	exAssign
	exTernary
	exCall
	exMember
	exIndex
	exArray
)

type tsExpr struct {
	kind                 tsExprKind
	val, op              string
	isInt, boolVal       bool
	prefix               bool
	left, right          *tsExpr
	cond, thenE, elseE   *tsExpr
	args                 []*tsExpr
}

type tsStmtKind uint8

const (
	stEmpty tsStmtKind = iota
	stBlock
	stVar
	stIf
	stFor
	stWhile
	stReturn
	stBreak
	stContinue
	stExpr
)

type tsVarDecl struct {
	name string
	init *tsExpr
}

type tsStmt struct {
	kind                  tsStmtKind
	body                  []*tsStmt
	decls                 []tsVarDecl
	cond, update, expr    *tsExpr
	thenB, elseB, init, loopB *tsStmt
}

type tsParsedFunc struct {
	params []string
	body   []*tsStmt
}

type tsParser struct {
	toks []tsTok
	pos  int
}

func (p *tsParser) peek(off int) tsTok {
	if idx := p.pos + off; idx < len(p.toks) {
		return p.toks[idx]
	}
	return p.toks[len(p.toks)-1]
}

func (p *tsParser) next() tsTok {
	t := p.toks[p.pos]
	if p.pos < len(p.toks)-1 {
		p.pos++
	}
	return t
}

func (p *tsParser) isPunc(v string) bool { return p.peek(0).kind == tokPunc && p.peek(0).val == v }

func (p *tsParser) match(kind tsTokKind, val string) bool {
	if t := p.peek(0); t.kind == kind && (val == "" || t.val == val) {
		p.next()
		return true
	}
	return false
}

func (p *tsParser) expect(kind tsTokKind, val string) (tsTok, error) {
	t := p.next()
	if t.kind != kind || (val != "" && t.val != val) {
		if val == "" {
			val = fmt.Sprintf("token(%d)", kind)
		}
		return t, fmt.Errorf("anonmotion/shader: expected %q, got %q", val, t.val)
	}
	return t, nil
}

func (p *tsParser) parseParenExpr() (*tsExpr, error) {
	if _, err := p.expect(tokPunc, "("); err != nil {
		return nil, err
	}
	e, err := p.parseExpr()
	if err != nil {
		return nil, err
	}
	_, err = p.expect(tokPunc, ")")
	return e, err
}

func (p *tsParser) parseExprList(closePunc string) ([]*tsExpr, error) {
	var items []*tsExpr
	for p.peek(0).kind != tokEOF && !p.isPunc(closePunc) {
		a, err := p.parseAssignment()
		if err != nil {
			return nil, err
		}
		items = append(items, a)
		if !p.match(tokPunc, ",") {
			break
		}
	}
	_, err := p.expect(tokPunc, closePunc)
	return items, err
}

func (p *tsParser) parseFunction() (*tsParsedFunc, error) {
	var params []string
	// Single-param arrow: `pos => ...`
	if p.peek(0).kind == tokID && p.peek(1).kind == tokOp && p.peek(1).val == "=>" {
		params = append(params, p.next().val)
		p.next()
		body, err := p.parseArrowBody()
		return &tsParsedFunc{params: params, body: body}, err
	}
	// Strip optional `function [name]` or ES6 shorthand method name before `(`.
	if p.match(tokID, "function") {
		p.match(tokID, "")
	} else if p.peek(0).kind == tokID && p.peek(1).kind == tokPunc && p.peek(1).val == "(" {
		p.next()
	}
	if _, err := p.expect(tokPunc, "("); err != nil {
		return nil, err
	}
	for p.peek(0).kind != tokEOF && !p.isPunc(")") {
		id, err := p.expect(tokID, "")
		if err != nil {
			return nil, err
		}
		params = append(params, id.val)
		if p.match(tokOp, "=") {
			if _, err := p.parseAssignment(); err != nil {
				return nil, err
			}
		}
		if !p.match(tokPunc, ",") {
			break
		}
	}
	if _, err := p.expect(tokPunc, ")"); err != nil {
		return nil, err
	}
	if p.match(tokOp, "=>") {
		body, err := p.parseArrowBody()
		return &tsParsedFunc{params: params, body: body}, err
	}
	blk, err := p.parseBlock()
	if err != nil {
		return nil, err
	}
	return &tsParsedFunc{params: params, body: blk.body}, nil
}

func (p *tsParser) parseArrowBody() ([]*tsStmt, error) {
	if p.isPunc("{") {
		blk, err := p.parseBlock()
		if err != nil {
			return nil, err
		}
		return blk.body, nil
	}
	e, err := p.parseExpr()
	if err != nil {
		return nil, err
	}
	return []*tsStmt{{kind: stReturn, expr: e}}, nil
}

func (p *tsParser) parseBlock() (*tsStmt, error) {
	if _, err := p.expect(tokPunc, "{"); err != nil {
		return nil, err
	}
	var body []*tsStmt
	for p.peek(0).kind != tokEOF && !p.isPunc("}") {
		st, err := p.parseStmt()
		if err != nil {
			return nil, err
		}
		body = append(body, st)
	}
	_, err := p.expect(tokPunc, "}")
	return &tsStmt{kind: stBlock, body: body}, err
}

func (p *tsParser) parseStmt() (*tsStmt, error) {
	t := p.peek(0)
	if p.match(tokPunc, ";") {
		return &tsStmt{kind: stEmpty}, nil
	}
	if p.isPunc("{") {
		return p.parseBlock()
	}
	if t.kind == tokID {
		switch t.val {
		case "const", "let", "var":
			st, err := p.parseVarDecl()
			p.match(tokPunc, ";")
			return st, err
		case "if":
			p.next()
			cond, err := p.parseParenExpr()
			if err != nil {
				return nil, err
			}
			thenB, err := p.parseStmt()
			if err != nil {
				return nil, err
			}
			var elseB *tsStmt
			if p.match(tokID, "else") {
				if elseB, err = p.parseStmt(); err != nil {
					return nil, err
				}
			}
			return &tsStmt{kind: stIf, cond: cond, thenB: thenB, elseB: elseB}, nil
		case "for":
			p.next()
			if _, err := p.expect(tokPunc, "("); err != nil {
				return nil, err
			}
			var initSt *tsStmt
			if !p.match(tokPunc, ";") {
				var err error
				if nt := p.peek(0); nt.kind == tokID && (nt.val == "let" || nt.val == "var" || nt.val == "const") {
					initSt, err = p.parseVarDecl()
				} else if e, eErr := p.parseExpr(); eErr != nil {
					err = eErr
				} else {
					initSt = &tsStmt{kind: stExpr, expr: e}
				}
				if err != nil {
					return nil, err
				}
				if _, err := p.expect(tokPunc, ";"); err != nil {
					return nil, err
				}
			}
			var cond, upd *tsExpr
			if !p.match(tokPunc, ";") {
				var err error
				if cond, err = p.parseExpr(); err != nil {
					return nil, err
				}
				if _, err := p.expect(tokPunc, ";"); err != nil {
					return nil, err
				}
			}
			if !p.isPunc(")") {
				var err error
				if upd, err = p.parseExpr(); err != nil {
					return nil, err
				}
			}
			if _, err := p.expect(tokPunc, ")"); err != nil {
				return nil, err
			}
			body, err := p.parseStmt()
			return &tsStmt{kind: stFor, init: initSt, cond: cond, update: upd, loopB: body}, err
		case "while":
			p.next()
			cond, err := p.parseParenExpr()
			if err != nil {
				return nil, err
			}
			body, err := p.parseStmt()
			return &tsStmt{kind: stWhile, cond: cond, loopB: body}, err
		case "return":
			p.next()
			var expr *tsExpr
			if nt := p.peek(0); nt.kind != tokEOF && !p.isPunc(";") && !p.isPunc("}") {
				var err error
				if expr, err = p.parseExpr(); err != nil {
					return nil, err
				}
			}
			p.match(tokPunc, ";")
			return &tsStmt{kind: stReturn, expr: expr}, nil
		case "break", "continue":
			p.next()
			p.match(tokPunc, ";")
			if t.val == "break" {
				return &tsStmt{kind: stBreak}, nil
			}
			return &tsStmt{kind: stContinue}, nil
		}
	}
	e, err := p.parseExpr()
	p.match(tokPunc, ";")
	return &tsStmt{kind: stExpr, expr: e}, err
}

func (p *tsParser) parseVarDecl() (*tsStmt, error) {
	p.next()
	var decls []tsVarDecl
	for {
		id, err := p.expect(tokID, "")
		if err != nil {
			return nil, err
		}
		var init *tsExpr
		if p.match(tokOp, "=") {
			if init, err = p.parseAssignment(); err != nil {
				return nil, err
			}
		}
		decls = append(decls, tsVarDecl{name: id.val, init: init})
		if !p.match(tokPunc, ",") {
			break
		}
	}
	return &tsStmt{kind: stVar, decls: decls}, nil
}

func (p *tsParser) parseExpr() (*tsExpr, error) { return p.parseAssignment() }

func (p *tsParser) parseAssignment() (*tsExpr, error) {
	left, err := p.parseTernary()
	if err != nil {
		return nil, err
	}
	if t := p.peek(0); t.kind == tokOp && (t.val == "=" || t.val == "+=" || t.val == "-=" || t.val == "*=" || t.val == "/=" || t.val == "%=") {
		p.next()
		right, err := p.parseAssignment()
		return &tsExpr{kind: exAssign, op: t.val, left: left, right: right}, err
	}
	return left, nil
}

func (p *tsParser) parseTernary() (*tsExpr, error) {
	cond, err := p.parseBinary(1)
	if err != nil || !p.match(tokPunc, "?") {
		return cond, err
	}
	thenE, err := p.parseAssignment()
	if err != nil {
		return nil, err
	}
	if _, err := p.expect(tokPunc, ":"); err != nil {
		return nil, err
	}
	elseE, err := p.parseAssignment()
	return &tsExpr{kind: exTernary, cond: cond, thenE: thenE, elseE: elseE}, err
}

func binOpPrec(op string) int {
	switch op {
	case "||":
		return 1
	case "&&":
		return 2
	case "|":
		return 3
	case "^":
		return 4
	case "&":
		return 5
	case "==", "!=", "===", "!==":
		return 6
	case "<", "<=", ">", ">=":
		return 7
	case "<<", ">>":
		return 8
	case "+", "-":
		return 9
	case "*", "/", "%":
		return 10
	case "**":
		return 11
	}
	return 0
}

func (p *tsParser) parseBinary(minPrec int) (*tsExpr, error) {
	left, err := p.parseUnary()
	if err != nil {
		return nil, err
	}
	for {
		t := p.peek(0)
		if t.kind != tokOp {
			break
		}
		prec := binOpPrec(t.val)
		if prec < minPrec {
			break
		}
		p.next()
		op := t.val
		if op == "===" {
			op = "=="
		} else if op == "!==" {
			op = "!="
		}
		nextPrec := prec + 1
		if op == "**" {
			nextPrec = prec // right-associative
		}
		right, err := p.parseBinary(nextPrec)
		if err != nil {
			return nil, err
		}
		left = &tsExpr{kind: exBin, op: op, left: left, right: right}
	}
	return left, nil
}

func (p *tsParser) parseUnary() (*tsExpr, error) {
	if t := p.peek(0); t.kind == tokOp && (t.val == "-" || t.val == "+" || t.val == "!" || t.val == "~" || t.val == "++" || t.val == "--") {
		p.next()
		arg, err := p.parseUnary()
		return &tsExpr{kind: exUnary, op: t.val, left: arg, prefix: true}, err
	}
	return p.parsePostfix()
}

func (p *tsParser) parsePostfix() (*tsExpr, error) {
	expr, err := p.parsePrimary()
	if err != nil {
		return nil, err
	}
	for {
		switch {
		case p.match(tokPunc, "("):
			args, err := p.parseExprList(")")
			if err != nil {
				return nil, err
			}
			expr = &tsExpr{kind: exCall, left: expr, args: args}
		case p.match(tokPunc, "."):
			prop, err := p.expect(tokID, "")
			if err != nil {
				return nil, err
			}
			expr = &tsExpr{kind: exMember, left: expr, val: prop.val}
		case p.match(tokPunc, "["):
			idx, err := p.parseExpr()
			if err != nil {
				return nil, err
			}
			if _, err := p.expect(tokPunc, "]"); err != nil {
				return nil, err
			}
			expr = &tsExpr{kind: exIndex, left: expr, right: idx}
		case p.peek(0).kind == tokOp && (p.peek(0).val == "++" || p.peek(0).val == "--"):
			expr = &tsExpr{kind: exUnary, op: p.next().val, left: expr}
		default:
			return expr, nil
		}
	}
}

func (p *tsParser) parsePrimary() (*tsExpr, error) {
	t := p.peek(0)
	if t.kind == tokNum {
		p.next()
		return &tsExpr{kind: exNum, val: t.val, isInt: t.isInt}, nil
	}
	if t.kind == tokID {
		p.next()
		if t.val == "true" || t.val == "false" {
			return &tsExpr{kind: exBool, boolVal: t.val == "true"}, nil
		}
		return &tsExpr{kind: exID, val: t.val}, nil
	}
	if p.isPunc("(") {
		return p.parseParenExpr()
	}
	if p.match(tokPunc, "[") {
		items, err := p.parseExprList("]")
		return &tsExpr{kind: exArray, args: items}, err
	}
	return nil, fmt.Errorf("anonmotion/shader: unexpected token %q", t.val)
}

// 3. Kage Emitter
var goReservedKeywords = map[string]bool{
	"break": true, "default": true, "func": true, "interface": true, "select": true,
	"case": true, "defer": true, "go": true, "map": true, "struct": true,
	"chan": true, "else": true, "goto": true, "package": true, "switch": true,
	"const": true, "fallthrough": true, "if": true, "range": true, "type": true,
	"continue": true, "for": true, "import": true, "return": true, "var": true,
}

const (
	fnFloatArg uint8 = 1 << iota
	fnMath
)

var tsBuiltinFlags = map[string]uint8{
	"sin": fnMath | fnFloatArg, "cos": fnMath | fnFloatArg, "tan": fnMath | fnFloatArg,
	"asin": fnMath | fnFloatArg, "acos": fnMath | fnFloatArg, "atan": fnMath | fnFloatArg, "atan2": fnMath | fnFloatArg,
	"pow": fnMath | fnFloatArg, "exp": fnMath | fnFloatArg, "exp2": fnMath | fnFloatArg,
	"log": fnMath | fnFloatArg, "log2": fnMath | fnFloatArg, "sqrt": fnMath | fnFloatArg,
	"abs": fnMath | fnFloatArg, "sign": fnMath | fnFloatArg, "floor": fnMath | fnFloatArg,
	"ceil": fnMath | fnFloatArg, "trunc": fnMath | fnFloatArg, "min": fnMath | fnFloatArg, "max": fnMath | fnFloatArg,
	"inversesqrt": fnFloatArg, "fract": fnFloatArg, "mod": fnFloatArg, "clamp": fnFloatArg, "mix": fnFloatArg,
	"step": fnFloatArg, "smoothstep": fnFloatArg, "length": fnFloatArg, "distance": fnFloatArg, "dot": fnFloatArg,
	"cross": fnFloatArg, "normalize": fnFloatArg, "reflect": fnFloatArg, "refract": fnFloatArg,
	"vec2": fnFloatArg, "vec3": fnFloatArg, "vec4": fnFloatArg, "mat2": fnFloatArg, "mat3": fnFloatArg, "mat4": fnFloatArg,
}

var tsMathConsts = map[string]string{
	"PI": "3.141592653589793", "E": "2.718281828459045", "SQRT2": "1.4142135623730951",
	"SQRT1_2": "0.7071067811865476", "LN2": "0.6931471805599453", "LN10": "2.302585092994046",
	"LOG2E": "1.4426950408889634", "LOG10E": "0.4342944819032518",
}

func kageSafeIdent(name string) string {
	if goReservedKeywords[name] {
		return "_k_" + name
	}
	return name
}

func normalizeKageType(t string) string {
	s := strings.TrimSpace(t)
	if idx := strings.IndexByte(s, '['); idx > 0 && strings.HasSuffix(s, "]") {
		if sz := s[idx+1 : len(s)-1]; isAllDigits(sz) {
			return "[" + sz + "]" + s[:idx]
		}
	}
	return s
}

type kageEmitter struct {
	uniformParam     string
	uniformTypes     map[string]string
	helperParamTypes map[string][]string
	intVars          map[string]bool
	tmpCount         int
}

func (em *kageEmitter) isIntExpr(e *tsExpr) bool {
	if e == nil {
		return false
	}
	switch e.kind {
	case exNum:
		return e.isInt
	case exID:
		return em.intVars[e.val] || em.uniformTypes[e.val] == "int" || em.uniformTypes[e.val] == "uint"
	case exCall:
		return e.left.kind == exID && (e.left.val == "int" || e.left.val == "uint" || e.left.val == "instanceIndex")
	case exMember:
		ut := em.uniformTypes[e.val]
		return em.uniformParam != "" && e.left.kind == exID && e.left.val == em.uniformParam && (ut == "int" || ut == "uint")
	case exUnary:
		return em.isIntExpr(e.left)
	case exBin:
		return em.isIntExpr(e.left) && em.isIntExpr(e.right)
	}
	return false
}

func (em *kageEmitter) emitStmts(stmts []*tsStmt, indent string, out *[]string) {
	for _, s := range stmts {
		em.emitStmt(s, indent, out)
	}
}

func (em *kageEmitter) emitBodyInner(s *tsStmt, indent string, out *[]string) {
	if s.kind == stBlock {
		em.emitStmts(s.body, indent, out)
	} else {
		em.emitStmt(s, indent, out)
	}
}

func (em *kageEmitter) emitStmt(s *tsStmt, indent string, out *[]string) {
	switch s.kind {
	case stBlock:
		*out = append(*out, indent+"{")
		em.emitStmts(s.body, indent+"\t", out)
		*out = append(*out, indent+"}")
	case stVar:
		for _, d := range s.decls {
			name := kageSafeIdent(d.name)
			if d.init == nil {
				*out = append(*out, fmt.Sprintf("%svar %s float", indent, name))
				continue
			}
			initInt := (d.init.kind == exCall && d.init.left.kind == exID && (d.init.left.val == "int" || d.init.left.val == "uint" || d.init.left.val == "instanceIndex")) ||
				(d.init.kind == exID && em.intVars[d.init.val])
			if initInt {
				em.intVars[d.name] = true
			}
			rhs := em.emitExpr(d.init, out, indent, initInt, !initInt)
			*out = append(*out, fmt.Sprintf("%s%s := %s", indent, name, rhs))
		}
	case stIf:
		cond := em.emitExpr(s.cond, out, indent, false, false)
		*out = append(*out, fmt.Sprintf("%sif %s {", indent, cond))
		em.emitBodyInner(s.thenB, indent+"\t", out)
		if s.elseB != nil {
			if s.elseB.kind == stIf {
				var elseLines []string
				em.emitStmt(s.elseB, indent, &elseLines)
				if len(elseLines) > 0 {
					elseLines[0] = indent + "} else " + strings.TrimLeft(elseLines[0], "\t ")
					*out = append(*out, elseLines...)
				}
			} else {
				*out = append(*out, indent+"} else {")
				em.emitBodyInner(s.elseB, indent+"\t", out)
				*out = append(*out, indent+"}")
			}
		} else {
			*out = append(*out, indent+"}")
		}
	case stFor:
		prevInts := maps.Clone(em.intVars)
		initStr, condStr, updStr := "", "", ""
		if s.init != nil {
			if s.init.kind == stVar && len(s.init.decls) == 1 {
				d := s.init.decls[0]
				isIntInit := d.init != nil && ((d.init.kind == exNum && d.init.isInt) || em.isIntExpr(d.init))
				if isIntInit {
					em.intVars[d.name] = true
				}
				rhs := "0"
				if d.init != nil {
					rhs = em.emitExpr(d.init, out, indent, isIntInit, !isIntInit)
				}
				initStr = fmt.Sprintf("%s := %s", kageSafeIdent(d.name), rhs)
			} else if s.init.kind == stExpr {
				initStr = em.emitExpr(s.init.expr, out, indent, true, false)
			}
		}
		if s.cond != nil {
			condStr = em.emitExpr(s.cond, out, indent, true, false)
		}
		if s.update != nil {
			updStr = em.emitExpr(s.update, out, indent, true, false)
		}
		*out = append(*out, fmt.Sprintf("%sfor %s; %s; %s {", indent, initStr, condStr, updStr))
		em.emitBodyInner(s.loopB, indent+"\t", out)
		*out = append(*out, indent+"}")
		em.intVars = prevInts
	case stWhile:
		cond := em.emitExpr(s.cond, out, indent, false, false)
		*out = append(*out, fmt.Sprintf("%sfor %s {", indent, cond))
		em.emitBodyInner(s.loopB, indent+"\t", out)
		*out = append(*out, indent+"}")
	case stReturn:
		if s.expr == nil {
			*out = append(*out, indent+"return")
			return
		}
		val := em.emitExpr(s.expr, out, indent, false, true)
		*out = append(*out, fmt.Sprintf("%sreturn %s", indent, val))
	case stBreak:
		*out = append(*out, indent+"break")
	case stContinue:
		*out = append(*out, indent+"continue")
	case stExpr:
		val := em.emitExpr(s.expr, out, indent, false, false)
		*out = append(*out, indent+val)
	}
}

func (em *kageEmitter) emitExpr(e *tsExpr, pre *[]string, indent string, keepInt, forceFloatLit bool) string {
	switch e.kind {
	case exNum:
		if forceFloatLit && e.isInt && !strings.HasPrefix(e.val, "0x") && !strings.HasPrefix(e.val, "0X") {
			return e.val + ".0"
		}
		return e.val
	case exBool:
		if e.boolVal {
			return "true"
		}
		return "false"
	case exID:
		name := kageSafeIdent(e.val)
		if !keepInt && em.intVars[e.val] {
			return "float(" + name + ")"
		}
		return name
	case exUnary:
		if e.op == "++" || e.op == "--" {
			return em.emitExpr(e.left, pre, indent, true, false) + e.op
		}
		arg := em.emitExpr(e.left, pre, indent, keepInt, forceFloatLit)
		if e.op == "+" {
			return arg
		}
		return "(" + e.op + arg + ")"
	case exAssign:
		lhsIsInt := e.left.kind == exID && em.intVars[e.left.val]
		lhs := em.emitExpr(e.left, pre, indent, true, false)
		rhs := em.emitExpr(e.right, pre, indent, lhsIsInt, !lhsIsInt)
		if e.op == "%=" && !lhsIsInt {
			return lhs + " = mod(" + lhs + ", " + rhs + ")"
		}
		return lhs + " " + e.op + " " + rhs
	case exTernary:
		tmp := fmt.Sprintf("_t%d", em.tmpCount)
		em.tmpCount++
		cond := em.emitExpr(e.cond, pre, indent, false, false)
		var preT, preF []string
		tv := em.emitExpr(e.thenE, &preT, indent+"\t", keepInt, !keepInt)
		fv := em.emitExpr(e.elseE, &preF, indent+"\t", keepInt, !keepInt)
		*pre = append(*pre, preF...)
		*pre = append(*pre, fmt.Sprintf("%s%s := %s", indent, tmp, fv), fmt.Sprintf("%sif %s {", indent, cond))
		*pre = append(*pre, preT...)
		*pre = append(*pre, fmt.Sprintf("%s\t%s = %s", indent, tmp, tv), indent+"}")
		return tmp
	case exBin:
		if e.op == "**" {
			return "pow(" + em.emitExpr(e.left, pre, indent, false, true) + ", " + em.emitExpr(e.right, pre, indent, false, true) + ")"
		}
		useInt := em.isIntExpr(e.left) && em.isIntExpr(e.right) &&
			(keepInt || binOpPrec(e.op) >= 3 && binOpPrec(e.op) <= 8)
		l := em.emitExpr(e.left, pre, indent, useInt, !useInt)
		r := em.emitExpr(e.right, pre, indent, useInt, !useInt)
		if e.op == "%" && !useInt {
			return "mod(" + l + ", " + r + ")"
		}
		return "(" + l + " " + e.op + " " + r + ")"
	case exMember:
		if em.uniformParam != "" && e.left.kind == exID && e.left.val == em.uniformParam {
			uname, ut := kageSafeIdent(e.val), em.uniformTypes[e.val]
			if !keepInt && (ut == "int" || ut == "uint") {
				return "float(" + uname + ")"
			}
			return uname
		}
		if e.left.kind == exID && e.left.val == "Math" {
			if c, ok := tsMathConsts[e.val]; ok {
				return c
			}
		}
		return em.emitExpr(e.left, pre, indent, true, false) + "." + e.val
	case exIndex:
		return em.emitExpr(e.left, pre, indent, true, false) + "[" + em.emitExpr(e.right, pre, indent, true, false) + "]"
	case exArray:
		items := make([]string, len(e.args))
		for i, it := range e.args {
			items[i] = em.emitExpr(it, pre, indent, false, true)
		}
		return fmt.Sprintf("[%d]float{%s}", len(items), strings.Join(items, ", "))
	case exCall:
		fnName := ""
		if e.left.kind == exMember && e.left.left.kind == exID && e.left.left.val == "Math" && tsBuiltinFlags[e.left.val]&fnMath != 0 {
			fnName = e.left.val
		} else if e.left.kind == exID {
			fnName = e.left.val
		}
		if fnName != "" {
			if len(e.args) == 1 && len(fnName) == 4 && strings.HasPrefix(fnName, "vec") && fnName[3] >= '2' && fnName[3] <= '4' {
				v := em.emitExpr(e.args[0], pre, indent, false, true)
				return fnName + "(" + strings.Repeat(v+", ", int(fnName[3]-'1')) + v + ")"
			}
			expectInt := fnName == "int" || fnName == "uint" || fnName == "float" || fnName == "instanceData"
			isFloatFn := tsBuiltinFlags[fnName]&fnFloatArg != 0
			helperParams := em.helperParamTypes[fnName]
			args := make([]string, len(e.args))
			for i, a := range e.args {
				ki, ff := expectInt, !expectInt
				if i < len(helperParams) {
					ki = helperParams[i] == "int" || helperParams[i] == "uint"
					ff = !ki
				} else if isFloatFn {
					ki, ff = false, true
				}
				args[i] = em.emitExpr(a, pre, indent, ki, ff)
			}
			return kageSafeIdent(fnName) + "(" + strings.Join(args, ", ") + ")"
		}
		callee := em.emitExpr(e.left, pre, indent, true, false)
		args := make([]string, len(e.args))
		for i, a := range e.args {
			args[i] = em.emitExpr(a, pre, indent, false, false)
		}
		return callee + "(" + strings.Join(args, ", ") + ")"
	}
	return ""
}

func parseTSFunc(label, src string) (*tsParsedFunc, error) {
	toks, err := tsTokenize(src)
	if err != nil {
		return nil, fmt.Errorf("%s: %w", label, err)
	}
	parsed, err := (&tsParser{toks: toks}).parseFunction()
	if err != nil {
		return nil, fmt.Errorf("%s: %w", label, err)
	}
	return parsed, nil
}

func CompileToKage(spec Spec) (string, error) {
	var b strings.Builder
	b.WriteString("package main\n\n")

	if len(spec.Consts) > 0 {
		for _, c := range spec.Consts {
			switch v := c.Value.(type) {
			case bool:
				fmt.Fprintf(&b, "const %s = %v\n", kageSafeIdent(c.Name), v)
			case int64:
				fmt.Fprintf(&b, "const %s = %d.0\n", kageSafeIdent(c.Name), v)
			case float64:
				if v == float64(int64(v)) {
					fmt.Fprintf(&b, "const %s = %d.0\n", kageSafeIdent(c.Name), int64(v))
				} else {
					fmt.Fprintf(&b, "const %s = %g\n", kageSafeIdent(c.Name), v)
				}
			}
		}
		b.WriteByte('\n')
	}

	uniformTypes := make(map[string]string, len(spec.Uniforms))
	if len(spec.Uniforms) > 0 {
		for _, u := range spec.Uniforms {
			kt := normalizeKageType(u.Type)
			uniformTypes[u.Name] = kt
			fmt.Fprintf(&b, "var %s %s\n", kageSafeIdent(u.Name), kt)
		}
		b.WriteByte('\n')
	}

	helperParamTypes := make(map[string][]string, len(spec.Helpers))
	for _, h := range spec.Helpers {
		pts := make([]string, len(h.Params))
		for i, hp := range h.Params {
			pts[i] = normalizeKageType(hp.Type)
		}
		helperParamTypes[h.Name] = pts
	}

	emitFunc := func(sig, uniformParam string, intVars map[string]bool, body []*tsStmt, trailing string) {
		em := &kageEmitter{uniformParam: uniformParam, uniformTypes: uniformTypes, helperParamTypes: helperParamTypes, intVars: intVars}
		var lines []string
		em.emitStmts(body, "\t", &lines)
		fmt.Fprintf(&b, "%s {\n%s\n}%s", sig, strings.Join(lines, "\n"), trailing)
	}

	for _, h := range spec.Helpers {
		parsed, err := parseTSFunc("helper "+h.Name, h.Source)
		if err != nil {
			return "", err
		}
		intVars := make(map[string]bool)
		paramDecls := make([]string, len(h.Params))
		for i, hp := range h.Params {
			pt, actual := normalizeKageType(hp.Type), hp.Name
			if i < len(parsed.params) && parsed.params[i] != "" {
				actual = parsed.params[i]
			}
			if pt == "int" || pt == "uint" {
				intVars[actual] = true
			}
			paramDecls[i] = kageSafeIdent(actual) + " " + pt
		}
		uniformParam := ""
		if len(parsed.params) > len(h.Params) {
			uniformParam = parsed.params[len(h.Params)]
		}
		ret := ""
		if h.Returns != "" {
			ret = " " + normalizeKageType(h.Returns)
		}
		emitFunc(fmt.Sprintf("func %s(%s)%s", kageSafeIdent(h.Name), strings.Join(paramDecls, ", "), ret), uniformParam, intVars, parsed.body, "\n\n")
	}

	parsed, err := parseTSFunc(spec.EntryKind, spec.EntrySource)
	if err != nil {
		return "", err
	}
	paramAt := func(idx int, fallback string) string {
		if idx < len(parsed.params) && parsed.params[idx] != "" {
			return kageSafeIdent(parsed.params[idx])
		}
		return fallback
	}
	rawParamAt := func(idx int) string {
		if idx < len(parsed.params) {
			return parsed.params[idx]
		}
		return ""
	}
	var sig, uniformParam string
	switch spec.EntryKind {
	case "Fragment":
		sig, uniformParam = fmt.Sprintf("func Fragment(%s vec4, %s vec2) vec4", paramAt(2, "_dst"), paramAt(0, "_pos")), rawParamAt(1)
	case "ColorEffect":
		sig, uniformParam = fmt.Sprintf("func ColorEffect(%s vec2, %s vec4) vec4", paramAt(0, "_pos"), paramAt(1, "_color")), rawParamAt(2)
	case "DistortionEffect":
		sig, uniformParam = fmt.Sprintf("func DistortionEffect(%s vec2) vec2", paramAt(0, "_pos")), rawParamAt(1)
	case "LayerEffect":
		sig, uniformParam = fmt.Sprintf("func LayerEffect(%s vec2) vec4", paramAt(0, "_pos")), rawParamAt(1)
	default:
		return "", fmt.Errorf("anonmotion/shader: unknown entry kind %q", spec.EntryKind)
	}
	emitFunc(sig, uniformParam, make(map[string]bool), parsed.body, "\n")
	return b.String(), nil
}
