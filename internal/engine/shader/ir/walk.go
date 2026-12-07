package ir

import "maps"

// VisitExpr invokes fn on e and every descendant expression (stopping early if fn returns false).
func VisitExpr(e Expr, fn func(Expr) bool) bool {
	if e == nil {
		return true
	}
	if !fn(e) {
		return false
	}
	switch ex := e.(type) {
	case *Unary:
		return VisitExpr(ex.X, fn)
	case *Binary:
		return VisitExpr(ex.Left, fn) && VisitExpr(ex.Right, fn)
	case *Swizzle:
		return VisitExpr(ex.X, fn)
	case *Index:
		return VisitExpr(ex.X, fn) && VisitExpr(ex.Index, fn)
	case *Call:
		for _, a := range ex.Args {
			if !VisitExpr(a, fn) {
				return false
			}
		}
	case *Cast:
		return VisitExpr(ex.X, fn)
	case *ArrayLit:
		for _, it := range ex.Items {
			if !VisitExpr(it, fn) {
				return false
			}
		}
	}
	return true
}

// VisitStmts visits every expression inside stmts, passing each expression to fn
// along with the currently shadowed local variable names.
func VisitStmts(stmts []Stmt, parentShadow map[string]bool, fn func(e Expr, shadow map[string]bool) bool) bool {
	shadow := maps.Clone(parentShadow)
	if shadow == nil {
		shadow = make(map[string]bool)
	}
	for _, s := range stmts {
		if !visitStmt(s, shadow, fn) {
			return false
		}
	}
	return true
}

func visitStmt(s Stmt, shadow map[string]bool, fn func(Expr, map[string]bool) bool) bool {
	if s == nil {
		return true
	}
	check := func(e Expr) bool {
		return VisitExpr(e, func(cur Expr) bool { return fn(cur, shadow) })
	}
	switch st := s.(type) {
	case *BlockStmt:
		return VisitStmts(st.Body, shadow, fn)
	case *VarStmt:
		if !check(st.Init) {
			return false
		}
		shadow[st.Name] = true
	case *AssignStmt:
		return check(st.Left) && check(st.Right)
	case *IncDecStmt:
		return check(st.X)
	case *IfStmt:
		return check(st.Cond) && VisitStmts(st.Then, shadow, fn) && VisitStmts(st.Else, shadow, fn)
	case *ForStmt:
		inner := maps.Clone(shadow)
		if !visitStmt(st.Init, inner, fn) {
			return false
		}
		checkInner := func(e Expr) bool {
			return VisitExpr(e, func(cur Expr) bool { return fn(cur, inner) })
		}
		return checkInner(st.Cond) && visitStmt(st.Update, inner, fn) && VisitStmts(st.Body, inner, fn)
	case *WhileStmt:
		return check(st.Cond) && VisitStmts(st.Body, shadow, fn)
	case *ReturnStmt:
		return check(st.Value)
	case *ExprStmt:
		return check(st.Expr)
	}
	return true
}

// FuncUsesAnyIdent reports whether fn references any unshadowed identifier or callee in names.
func FuncUsesAnyIdent(fn *Func, names map[string]bool) bool {
	if fn == nil || len(names) == 0 {
		return false
	}
	shadow := make(map[string]bool, len(fn.Params))
	for _, p := range fn.Params {
		shadow[p.Name] = true
	}
	found := false
	VisitStmts(fn.Body, shadow, func(e Expr, sh map[string]bool) bool {
		switch ex := e.(type) {
		case *Ident:
			if !sh[ex.Name] && names[ex.Name] {
				found = true
				return false
			}
		case *Call:
			if !sh[ex.Callee] && names[ex.Callee] {
				found = true
				return false
			}
		}
		return true
	})
	return found
}

// CloneFuncWithRename deep-clones fn under newName, renaming unshadowed identifiers and callees per rename.
func CloneFuncWithRename(fn *Func, newName string, rename map[string]string) *Func {
	params := make([]Param, len(fn.Params))
	shadow := make(map[string]bool, len(fn.Params))
	for i, p := range fn.Params {
		params[i] = p
		shadow[p.Name] = true
	}
	return &Func{
		Name:     newName,
		Params:   params,
		Return:   fn.Return,
		Body:     cloneStmts(fn.Body, rename, shadow),
		SourceID: fn.SourceID,
	}
}

func cloneStmts(stmts []Stmt, rename map[string]string, parentShadow map[string]bool) []Stmt {
	if len(stmts) == 0 {
		return nil
	}
	shadow := maps.Clone(parentShadow)
	out := make([]Stmt, len(stmts))
	for i, s := range stmts {
		out[i] = cloneStmt(s, rename, shadow)
	}
	return out
}

func cloneStmt(s Stmt, rename map[string]string, shadow map[string]bool) Stmt {
	if s == nil {
		return nil
	}
	switch st := s.(type) {
	case *BlockStmt:
		return &BlockStmt{Body: cloneStmts(st.Body, rename, shadow)}
	case *VarStmt:
		init := cloneExpr(st.Init, rename, shadow)
		shadow[st.Name] = true
		return &VarStmt{Name: st.Name, Type: st.Type, Init: init}
	case *AssignStmt:
		return &AssignStmt{Op: st.Op, Left: cloneExpr(st.Left, rename, shadow), Right: cloneExpr(st.Right, rename, shadow)}
	case *IncDecStmt:
		return &IncDecStmt{Op: st.Op, X: cloneExpr(st.X, rename, shadow)}
	case *IfStmt:
		return &IfStmt{
			Cond: cloneExpr(st.Cond, rename, shadow),
			Then: cloneStmts(st.Then, rename, shadow),
			Else: cloneStmts(st.Else, rename, shadow),
		}
	case *ForStmt:
		inner := maps.Clone(shadow)
		return &ForStmt{
			Init:   cloneStmt(st.Init, rename, inner),
			Cond:   cloneExpr(st.Cond, rename, inner),
			Update: cloneStmt(st.Update, rename, inner),
			Body:   cloneStmts(st.Body, rename, inner),
		}
	case *WhileStmt:
		return &WhileStmt{Cond: cloneExpr(st.Cond, rename, shadow), Body: cloneStmts(st.Body, rename, shadow)}
	case *ReturnStmt:
		return &ReturnStmt{Value: cloneExpr(st.Value, rename, shadow)}
	case *BreakStmt:
		return &BreakStmt{}
	case *ContStmt:
		return &ContStmt{}
	case *ExprStmt:
		return &ExprStmt{Expr: cloneExpr(st.Expr, rename, shadow)}
	}
	return s
}

func cloneExpr(e Expr, rename map[string]string, shadow map[string]bool) Expr {
	if e == nil {
		return nil
	}
	switch ex := e.(type) {
	case *LitFloat:
		return &LitFloat{Val: ex.Val}
	case *LitInt:
		return &LitInt{Val: ex.Val}
	case *LitBool:
		return &LitBool{Val: ex.Val}
	case *Ident:
		name := ex.Name
		if !shadow[name] {
			if r, ok := rename[name]; ok {
				name = r
			}
		}
		return &Ident{Name: name, Typ: ex.Typ}
	case *Unary:
		return &Unary{Op: ex.Op, X: cloneExpr(ex.X, rename, shadow), Typ: ex.Typ}
	case *Binary:
		return &Binary{Op: ex.Op, Left: cloneExpr(ex.Left, rename, shadow), Right: cloneExpr(ex.Right, rename, shadow), Typ: ex.Typ}
	case *Swizzle:
		return &Swizzle{X: cloneExpr(ex.X, rename, shadow), Fields: ex.Fields, Typ: ex.Typ}
	case *Index:
		return &Index{X: cloneExpr(ex.X, rename, shadow), Index: cloneExpr(ex.Index, rename, shadow), Typ: ex.Typ}
	case *Call:
		callee := ex.Callee
		if !shadow[callee] {
			if r, ok := rename[callee]; ok {
				callee = r
			}
		}
		args := make([]Expr, len(ex.Args))
		for i, a := range ex.Args {
			args[i] = cloneExpr(a, rename, shadow)
		}
		return &Call{Callee: callee, Args: args, Typ: ex.Typ}
	case *Cast:
		return &Cast{Target: ex.Target, X: cloneExpr(ex.X, rename, shadow)}
	case *ArrayLit:
		items := make([]Expr, len(ex.Items))
		for i, it := range ex.Items {
			items[i] = cloneExpr(it, rename, shadow)
		}
		return &ArrayLit{Elem: ex.Elem, Items: items}
	}
	return e
}
