package shader

import (
	"encoding/json"
	"fmt"
	"strings"
)

// Shared byte scanners used by both preprocess.go and compiler.go.

func isHexDigit(c byte) bool {
	return (c >= '0' && c <= '9') || (c >= 'a' && c <= 'f') || (c >= 'A' && c <= 'F')
}
func isIdentStart(c byte) bool {
	return (c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') || c == '_' || c == '$'
}
func isIdentPart(c byte) bool { return isIdentStart(c) || (c >= '0' && c <= '9') }

func isAllDigits(s string) bool {
	if s == "" {
		return false
	}
	for i := range len(s) {
		if s[i] < '0' || s[i] > '9' {
			return false
		}
	}
	return true
}

func scanIdent(src string, i int) int {
	for i < len(src) && isIdentPart(src[i]) {
		i++
	}
	return i
}

func skipComment(src string, i int) (int, bool) {
	n := len(src)
	if i+1 >= n || src[i] != '/' {
		return i, false
	}
	if src[i+1] == '/' {
		for i += 2; i < n && src[i] != '\n'; i++ {
		}
		return i, true
	}
	if src[i+1] == '*' {
		for i += 2; i+1 < n && !(src[i] == '*' && src[i+1] == '/'); i++ {
		}
		if i+1 < n {
			return i + 2, true
		}
		return n, true
	}
	return i, false
}

func skipJSString(src string, start int) int {
	quote := src[start]
	for i := start + 1; i < len(src); i++ {
		if src[i] == '\\' {
			i++
		} else if src[i] == quote {
			return i + 1
		}
	}
	return len(src)
}

func skipJSStringOrComment(src string, i int) (int, bool) {
	if c := src[i]; c == '"' || c == '\'' || c == '`' {
		return skipJSString(src, i), true
	}
	return skipComment(src, i)
}

func skipWSAndComments(src string, i int) int {
	for i < len(src) {
		if src[i] <= ' ' {
			i++
		} else if next, ok := skipComment(src, i); ok {
			i = next
		} else {
			break
		}
	}
	return i
}

func skipOptionalFuncHeader(src string, pos int) (int, string) {
	if !strings.HasPrefix(src[pos:], "function") || (pos+8 < len(src) && isIdentPart(src[pos+8])) {
		return pos, ""
	}
	pos = skipWSAndComments(src, pos+8)
	name := ""
	if pos < len(src) && isIdentStart(src[pos]) {
		end := scanIdent(src, pos)
		name = src[pos:end]
		pos = skipWSAndComments(src, end)
	}
	return pos, name
}

func prevNonSpaceIdx(src string, pos int) int {
	for j := pos - 1; j >= 0; j-- {
		if src[j] > ' ' {
			return j
		}
	}
	return -1
}

func prevNonSpaceByte(src string, pos int) byte {
	if j := prevNonSpaceIdx(src, pos); j >= 0 {
		return src[j]
	}
	return 0
}

func prevWord(src string, pos int) string {
	j := prevNonSpaceIdx(src, pos)
	if j < 0 {
		return ""
	}
	end := j + 1
	for j >= 0 && isIdentPart(src[j]) {
		j--
	}
	return src[j+1 : end]
}

func inferEnclosingVarName(src string, identStart int) string {
	j := prevNonSpaceIdx(src, identStart)
	if j < 0 || src[j] != '=' {
		return ""
	}
	return prevWord(src, j)
}

func adjustDepth(c byte, depth int) int {
	switch c {
	case '(', '[', '{', '<':
		return depth + 1
	case ')', ']', '}', '>':
		if depth > 0 {
			return depth - 1
		}
	}
	return depth
}

func findMatchingDelim(src string, start int, open, close byte) int {
	depth := 0
	for i := start; i < len(src); {
		if next, ok := skipJSStringOrComment(src, i); ok {
			i = next
			continue
		}
		if src[i] == open {
			depth++
		} else if src[i] == close {
			depth--
			if depth == 0 {
				return i
			}
		}
		i++
	}
	return -1
}

func splitTopLevelMulti(s string, sep1, sep2 byte) []string {
	var out []string
	depth, start := 0, 0
	for i := range len(s) {
		c := s[i]
		if nd := adjustDepth(c, depth); nd != depth {
			depth = nd
		} else if depth == 0 && (c == sep1 || (sep2 != 0 && c == sep2)) {
			out = append(out, s[start:i])
			start = i + 1
		}
	}
	return append(out, s[start:])
}

func findTopLevelByte(s string, target, notNext byte) int {
	depth := 0
	for i := range len(s) {
		c := s[i]
		if nd := adjustDepth(c, depth); nd != depth {
			depth = nd
		} else if depth == 0 && c == target && (notNext == 0 || i+1 >= len(s) || s[i+1] != notNext) {
			return i
		}
	}
	return -1
}

func parseTypedField(raw string) (name, typ string, optional, ok bool) {
	colon := findTopLevelByte(raw, ':', 0)
	if colon < 0 {
		return "", "", false, false
	}
	lhs := strings.TrimSpace(raw[:colon])
	optional = strings.HasSuffix(lhs, "?")
	name = strings.TrimSpace(strings.TrimSuffix(lhs, "?"))
	typ = strings.TrimSpace(raw[colon+1:])
	if eq := findTopLevelByte(typ, '=', '>'); eq >= 0 {
		typ = strings.TrimSpace(typ[:eq])
	}
	return name, typ, optional, true
}

var tsTypeToKage = map[string]string{
	"Float": "float", "Int": "int", "Uint": "uint", "Bool": "bool", "boolean": "bool",
	"Vec2": "vec2", "Vec3": "vec3", "Vec4": "vec4",
	"IVec2": "ivec2", "IVec3": "ivec3", "IVec4": "ivec4",
	"UVec2": "uvec2", "UVec3": "uvec3", "UVec4": "uvec4",
	"Mat2": "mat2", "Mat3": "mat3", "Mat4": "mat4",
	"void": "",
}

func mapTSTypeToKage(tsType string) (string, bool) {
	t := strings.TrimPrefix(strings.TrimSpace(tsType), "readonly ")
	if kt, ok := tsTypeToKage[t]; ok {
		return kt, true
	}
	for _, prefix := range []string{"FixedArray<", "ShaderArray<"} {
		if strings.HasPrefix(t, prefix) && strings.HasSuffix(t, ">") {
			parts := splitTopLevelMulti(t[len(prefix):len(t)-1], ',', 0)
			if len(parts) == 2 {
				elem, ok := mapTSTypeToKage(parts[0])
				sz := strings.TrimSpace(parts[1])
				if ok && elem != "" && isAllDigits(sz) {
					return "[" + sz + "]" + elem, true
				}
			}
		}
	}
	return "", false
}

// PreprocessTSShaders scans raw TypeScript source BEFORE esbuild strips types,
// rewriting defineShaderFunction(...) and defineShader(...) with extracted metadata.
func PreprocessTSShaders(filename, src string) (string, error) {
	if !strings.Contains(src, "defineShaderFunction") && !strings.Contains(src, "defineShaderFuntion") && !strings.Contains(src, "defineShader(") {
		return src, nil
	}
	typeAliases := collectObjectTypeAliases(src)
	var out strings.Builder
	out.Grow(len(src) + 256)

	for i, n := 0, len(src); i < n; {
		if next, ok := skipJSStringOrComment(src, i); ok {
			out.WriteString(src[i:next])
			i = next
			continue
		}
		if isIdentStart(src[i]) {
			start := i
			i = scanIdent(src, i+1)
			ident := src[start:i]
			if prevNonSpaceByte(src, start) != '.' && prevWord(src, start) != "function" {
				if j := skipWSAndComments(src, i); j < n && src[j] == '(' {
					if ident == "defineShaderFunction" || ident == "defineShaderFuntion" {
						injected, err := extractShaderFnMeta(filename, src, start, j)
						if err != nil {
							return "", err
						}
						out.WriteString(ident + ".__compiled(" + injected + ", ")
						i = j + 1
						continue
					}
					if ident == "defineShader" {
						if endParen := findMatchingDelim(src, j, '(', ')'); endParen > j {
							if inferred := extractShaderUniformsMeta(src[j+1:endParen], typeAliases); len(inferred) > 0 {
								metaJSON, _ := json.Marshal(inferred)
								out.WriteString("defineShader.__compiled(")
								out.Write(metaJSON)
								out.WriteString(", ")
								i = j + 1
								continue
							}
						}
					}
				}
			}
			out.WriteString(ident)
			continue
		}
		out.WriteByte(src[i])
		i++
	}
	return out.String(), nil
}

func extractShaderFnMeta(filename, src string, identStart, openParen int) (string, error) {
	lineNum := 1 + strings.Count(src[:identStart], "\n")
	endParen := findMatchingDelim(src, openParen, '(', ')')
	if endParen <= openParen {
		return "", fmt.Errorf("%s:%d: shaderFn: unclosed '('", filename, lineNum)
	}
	inner := strings.TrimSpace(src[openParen+1 : endParen])
	if strings.HasPrefix(inner, "\"") || strings.HasPrefix(inner, "'") {
		return "", fmt.Errorf("%s:%d: defineShaderFunction requires TypeScript type annotations directly on the function — write defineShaderFunction((p: Vec2): Float => ...) instead of passing string types", filename, lineNum)
	}

	fnName := inferEnclosingVarName(src, identStart)
	pos, explicitName := skipOptionalFuncHeader(inner, 0)
	if explicitName != "" {
		fnName = explicitName
	}
	if pos >= len(inner) || inner[pos] != '(' {
		return "", fmt.Errorf("%s:%d: shaderFn(%s): function parameters must be parenthesized with explicit TypeScript shader types, e.g. (p: Vec2): Float => ...", filename, lineNum, fnName)
	}
	closeParams := findMatchingDelim(inner, pos, '(', ')')
	if closeParams <= pos {
		return "", fmt.Errorf("%s:%d: shaderFn(%s): unclosed parameter list", filename, lineNum, fnName)
	}

	afterParams := skipWSAndComments(inner, closeParams+1)
	if afterParams >= len(inner) || inner[afterParams] != ':' {
		return "", fmt.Errorf("%s:%d: shaderFn(%s): missing explicit TypeScript return type annotation (e.g. ): Float => ...)", filename, lineNum, fnName)
	}
	retStart := skipWSAndComments(inner, afterParams+1)
	retEnd, depth := retStart, 0
	for ; retEnd < len(inner); retEnd++ {
		c := inner[retEnd]
		if depth == 0 && (c == '{' || (c == '=' && retEnd+1 < len(inner) && inner[retEnd+1] == '>')) {
			break
		}
		depth = adjustDepth(c, depth)
	}
	rawRet := strings.TrimSpace(inner[retStart:retEnd])
	retKage, ok := mapTSTypeToKage(rawRet)
	if !ok {
		return "", fmt.Errorf("%s:%d: shaderFn(%s): invalid return type %q (use Float, Int, Uint, Bool, Vec2, Vec3, Vec4, Mat2..Mat4, or void)", filename, lineNum, fnName, rawRet)
	}

	paramItems := splitTopLevelMulti(inner[pos+1:closeParams], ',', 0)
	var kageParams [][2]string
	for idx, item := range paramItems {
		item = strings.TrimSpace(item)
		if item == "" {
			continue
		}
		pName, pTypeRaw, isOptional, hasColon := parseTypedField(item)
		if !hasColon {
			return "", fmt.Errorf("%s:%d: shaderFn(%s): parameter %q must declare an explicit TypeScript shader type (e.g. %s: Float)", filename, lineNum, fnName, item, item)
		}
		if isOptional && idx == len(paramItems)-1 {
			continue
		}
		kt, ok := mapTSTypeToKage(pTypeRaw)
		if !ok || kt == "" {
			return "", fmt.Errorf("%s:%d: shaderFn(%s): parameter %q has unsupported shader type %q (use Float, Int, Uint, Bool, Vec2, Vec3, Vec4, IVec*, UVec*, Mat*, FixedArray<T, N>)", filename, lineNum, fnName, pName, pTypeRaw)
		}
		kageParams = append(kageParams, [2]string{pName, kt})
	}
	nameJSON, _ := json.Marshal(fnName)
	retJSON, _ := json.Marshal(retKage)
	paramsJSON, _ := json.Marshal(kageParams)
	return fmt.Sprintf("%s, %s, %s", nameJSON, retJSON, paramsJSON), nil
}

var entryUniformIdx = map[string]int{
	"fragment": 1, "layerEffect": 1, "distortionEffect": 1, "colorEffect": 2,
}

func extractShaderUniformsMeta(body string, typeAliases map[string]string) [][2]string {
	trimmed := strings.TrimSpace(body)
	var paramList string
	uIndex := 1
	if strings.HasPrefix(trimmed, "(") {
		if end := findMatchingDelim(trimmed, 0, '(', ')'); end > 0 {
			paramList = trimmed[1:end]
		}
	} else {
		paramList, uIndex, _ = findEntryMethodParams(trimmed)
	}
	if paramList == "" {
		return nil
	}
	parts := splitTopLevelMulti(paramList, ',', 0)
	if uIndex >= len(parts) {
		return nil
	}
	_, uType, _, ok := parseTypedField(strings.TrimSpace(parts[uIndex]))
	if !ok {
		return nil
	}
	if !strings.HasPrefix(uType, "{") {
		if resolved, found := typeAliases[uType]; found {
			uType = resolved
		} else {
			return nil
		}
	}
	if !strings.HasPrefix(uType, "{") || !strings.HasSuffix(uType, "}") {
		return nil
	}
	var out [][2]string
	for _, f := range splitTopLevelMulti(uType[1:len(uType)-1], ';', ',') {
		f = strings.TrimPrefix(strings.TrimSpace(f), "readonly ")
		if fname, ftype, _, ok := parseTypedField(f); ok {
			if kt, ok := mapTSTypeToKage(ftype); ok && kt != "" {
				out = append(out, [2]string{fname, kt})
			}
		}
	}
	return out
}

func findEntryMethodParams(src string) (string, int, bool) {
	depth := 0
	for i, n := 0, len(src); i < n; {
		if next, ok := skipJSStringOrComment(src, i); ok {
			i = next
			continue
		}
		switch c := src[i]; {
		case c == '{':
			depth++
			i++
		case c == '}':
			depth--
			i++
		case depth == 1 && isIdentStart(c):
			s := i
			i = scanIdent(src, i+1)
			uIdx, isEntry := entryUniformIdx[src[s:i]]
			if !isEntry {
				continue
			}
			j := skipWSAndComments(src, i)
			if j < n && src[j] == ':' {
				j, _ = skipOptionalFuncHeader(src, skipWSAndComments(src, j+1))
			}
			if j < n && src[j] == '(' {
				if end := findMatchingDelim(src, j, '(', ')'); end > j {
					return src[j+1 : end], uIdx, true
				}
			}
		default:
			i++
		}
	}
	return "", 0, false
}

func collectObjectTypeAliases(src string) map[string]string {
	out := make(map[string]string)
	for i, n := 0, len(src); i < n; {
		if next, ok := skipJSStringOrComment(src, i); ok {
			i = next
			continue
		}
		if isIdentStart(src[i]) {
			s := i
			i = scanIdent(src, i+1)
			if word := src[s:i]; word == "type" || word == "interface" {
				j := skipWSAndComments(src, i)
				if j < n && isIdentStart(src[j]) {
					ne := scanIdent(src, j+1)
					name := src[j:ne]
					j = skipWSAndComments(src, ne)
					if word == "type" && j < n && src[j] == '=' {
						j = skipWSAndComments(src, j+1)
					}
					if j < n && src[j] == '{' {
						if end := findMatchingDelim(src, j, '{', '}'); end > j {
							out[name] = src[j : end+1]
							i = end + 1
							continue
						}
					}
				}
			}
			continue
		}
		i++
	}
	return out
}
