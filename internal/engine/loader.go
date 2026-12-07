package engine

import (
	"fmt"
	"os"
	"path/filepath"
	"regexp"
	"slices"
	"strings"
	"sync"
	"sync/atomic"

	amshader "github.com/AnonTokyoLabs/AnonMotion/internal/engine/shader"
	"github.com/AnonTokyoLabs/AnonMotion/stdlib"
	"github.com/MoeForge/moejs"
	"github.com/evanw/esbuild/pkg/api"
)

const virtualMainModule = "anonmotion"

var stdlibCache sync.Map // map[string]*moejs.Module

func esbuildTransform(filename, src string, loader api.Loader, format api.Format) (string, error) {
	opts := api.TransformOptions{
		Sourcefile: filename, Loader: loader, Format: format,
		Target: api.ES2022, Charset: api.CharsetUTF8,
	}
	if format == api.FormatESModule {
		opts.JSX, opts.JSXImportSource = api.JSXAutomatic, virtualMainModule
	}
	res := api.Transform(src, opts)
	if len(res.Errors) > 0 {
		return "", fmt.Errorf("esbuild %s: %s", filename, formatEsbuildErrors(res.Errors))
	}
	return string(res.Code), nil
}

func getStdlibModule(canonical string) (*moejs.Module, error) {
	if cached, ok := stdlibCache.Load(canonical); ok {
		return cached.(*moejs.Module), nil
	}
	filename, src, err := stdlib.ReadSource(canonical)
	if err != nil {
		return nil, err
	}
	code, err := esbuildTransform("stdlib/"+filename, src, api.LoaderTS, api.FormatESModule)
	if err != nil {
		return nil, fmt.Errorf("anonmotion: %w", err)
	}
	if code, err = amshader.TransformJSShaders("stdlib/"+filename, code); err != nil {
		return nil, fmt.Errorf("anonmotion: shader transform stdlib %s: %w", canonical, err)
	}
	mod, err := moejs.Compile(canonical, code)
	if err != nil {
		return nil, fmt.Errorf("anonmotion: compile stdlib %s: %w", canonical, err)
	}
	actual, _ := stdlibCache.LoadOrStore(canonical, mod)
	return actual.(*moejs.Module), nil
}

func resolveStdlib(referrer moejs.Referrer, specifier string) (*moejs.Module, bool, error) {
	if info, ok := stdlib.Resolve(specifier); ok {
		mod, err := getStdlibModule(info.Canonical)
		return mod, true, err
	}
	if referrer != nil && stdlib.IsStdlibModule(referrer.Name()) {
		if info, ok := stdlib.ResolveRelative(referrer.Name(), specifier); ok {
			mod, err := getStdlibModule(info.Canonical)
			return mod, true, err
		}
	}
	return nil, false, nil
}

var compileCanvasScript = sync.OnceValues(func() (*moejs.Script, error) {
	filename, src, err := stdlib.ReadSource("@anonmotion/canvas")
	if err != nil {
		return nil, err
	}
	code, err := esbuildTransform("stdlib/"+filename, src, api.LoaderTS, api.FormatIIFE)
	if err != nil {
		return nil, fmt.Errorf("anonmotion: canvas runtime: %w", err)
	}
	return moejs.CompileScript("anonmotion/canvas", code)
})

// ensureCanvas2DRuntime lazily runs "anonmotion/canvas" as a compiled classic
// script inside a worker VM when <Canvas mode="2d"> is used without importing it.
func ensureCanvas2DRuntime(rt *moejs.Runtime) error {
	script, err := compileCanvasScript()
	if err != nil {
		return err
	}
	_, err = rt.RunScript(script)
	return err
}

// LoadedBundle holds a linked entry module along with its source file list,
// dynamic import() resolver, and static audio / precomputation metadata.
type LoadedBundle struct {
	EntryPath    string
	RootDir      string
	Module       *moejs.Module
	Importer     *moejs.Importer
	EntryExports []string

	mu       sync.Mutex
	files    []string
	fileSet  map[string]struct{}
	compiled map[string]*moejs.Module

	hasAudio       atomic.Bool
	hasPrecompWork atomic.Bool
	hasStatefulUI  atomic.Bool
}

func (b *LoadedBundle) Files() []string {
	if b == nil {
		return nil
	}
	b.mu.Lock()
	out := slices.Clone(b.files)
	b.mu.Unlock()
	return out
}

func (b *LoadedBundle) HasAudio() bool       { return b != nil && b.hasAudio.Load() }
func (b *LoadedBundle) HasPrecompWork() bool { return b != nil && b.hasPrecompWork.Load() }
func (b *LoadedBundle) HasStatefulUI() bool  { return b != nil && b.hasStatefulUI.Load() }

func (b *LoadedBundle) recordFileLocked(absPath string) {
	if b.fileSet == nil {
		b.fileSet = make(map[string]struct{})
	}
	if _, ok := b.fileSet[absPath]; !ok {
		b.fileSet[absPath] = struct{}{}
		b.files = append(b.files, absPath)
	}
}

func (b *LoadedBundle) loadDynamicModule(entryAbs string) (*moejs.Module, error) {
	b.mu.Lock()
	defer b.mu.Unlock()
	if m, ok := b.compiled[entryAbs]; ok {
		return m, nil
	}

	transformed := make(map[string]*transformedFile)
	var visit func(absPath string) error
	visit = func(absPath string) error {
		if _, ok := transformed[absPath]; ok {
			return nil
		}
		if _, ok := b.compiled[absPath]; ok {
			return nil
		}
		srcBytes, err := os.ReadFile(absPath)
		if err != nil {
			return fmt.Errorf("anonmotion: read %s: %w", absPath, err)
		}
		code, isJSON, err := transformToJS(absPath, string(srcBytes))
		if err != nil {
			return err
		}
		tf := &transformedFile{
			absPath: absPath, code: code, isJSON: isJSON,
			directAudio: !isJSON && moduleDirectlyTouchesAudio(code),
		}
		transformed[absPath] = tf
		b.recordFileLocked(absPath)
		if isJSON {
			return nil
		}
		baseDir := filepath.Dir(absPath)
		for _, spec := range extractImportSpecifiers(code) {
			if _, ok := stdlib.Resolve(spec); ok || !isRelativeSpec(spec) {
				continue
			}
			target, err := resolveLocalPath(baseDir, spec)
			if err != nil {
				continue
			}
			tf.localDeps = append(tf.localDeps, target)
			if err := visit(target); err != nil {
				return err
			}
		}
		return nil
	}
	if err := visit(entryAbs); err != nil {
		return nil, err
	}

	reachesAudio := propagateAudioReachability(transformed)
	for p, tf := range transformed {
		if reachesAudio[p] {
			b.hasAudio.Store(true)
		}
		if !tf.isJSON && moduleMayNeedPrecomp(tf.code) {
			b.hasPrecompWork.Store(true)
		}
		if !tf.isJSON && moduleUsesStatefulUI(tf.code) {
			b.hasStatefulUI.Store(true)
		}
	}
	for p, tf := range transformed {
		code := tf.code
		if !tf.isJSON && !reachesAudio[p] {
			code = appendNoAudioTags(code)
		}
		m, err := moejs.Compile(p, code)
		if err != nil {
			return nil, fmt.Errorf("anonmotion: moejs compile %s failed: %w", p, err)
		}
		b.compiled[p] = m
	}
	return b.compiled[entryAbs], nil
}

func propagateAudioReachability(transformed map[string]*transformedFile) map[string]bool {
	reachesAudio := make(map[string]bool, len(transformed))
	for p, tf := range transformed {
		reachesAudio[p] = tf.directAudio
	}
	for changed := true; changed; {
		changed = false
		for p, tf := range transformed {
			if reachesAudio[p] {
				continue
			}
			for _, dep := range tf.localDeps {
				if reachesAudio[dep] {
					reachesAudio[p], changed = true, true
					break
				}
			}
		}
	}
	return reachesAudio
}

type transformedFile struct {
	absPath     string
	code        string
	isJSON      bool
	directAudio bool
	localDeps   []string
}

func LoadModuleFile(entryPath string) (*LoadedBundle, error) {
	return LoadModuleFileForComposition(entryPath, "")
}

func isRelativeSpec(spec string) bool {
	return strings.HasPrefix(spec, "./") || strings.HasPrefix(spec, "../")
}

// LoadModuleFileForComposition compiles and links entryPath, automatically
// pruning unrelated compositions from a multi-composition project entry
// when compositionID selects a single imported composition module.
func LoadModuleFileForComposition(entryPath, compositionID string) (*LoadedBundle, error) {
	absEntry, err := filepath.Abs(entryPath)
	if err != nil {
		return nil, fmt.Errorf("anonmotion: resolve entry path: %w", err)
	}
	rootDir := filepath.Dir(absEntry)
	prunedEntryCode, hasPrunedEntry := tryPruneProjectEntry(absEntry, compositionID)

	transformed := make(map[string]*transformedFile)
	var files []string

	var visit func(absPath string) error
	visit = func(absPath string) error {
		if _, ok := transformed[absPath]; ok {
			return nil
		}
		var code string
		var isJSON bool
		if hasPrunedEntry && absPath == absEntry {
			code = prunedEntryCode
		} else {
			srcBytes, err := os.ReadFile(absPath)
			if err != nil {
				return fmt.Errorf("anonmotion: read %s: %w", absPath, err)
			}
			if code, isJSON, err = transformToJS(absPath, string(srcBytes)); err != nil {
				return err
			}
		}
		tf := &transformedFile{
			absPath: absPath, code: code, isJSON: isJSON,
			directAudio: !isJSON && moduleDirectlyTouchesAudio(code),
		}
		transformed[absPath] = tf
		files = append(files, absPath)
		if isJSON {
			return nil
		}
		baseDir := filepath.Dir(absPath)
		for _, spec := range extractImportSpecifiers(code) {
			if _, ok := stdlib.Resolve(spec); ok || !isRelativeSpec(spec) {
				continue
			}
			target, err := resolveLocalPath(baseDir, spec)
			if err != nil {
				continue
			}
			tf.localDeps = append(tf.localDeps, target)
			if err := visit(target); err != nil {
				return err
			}
		}
		return nil
	}
	if err := visit(absEntry); err != nil {
		return nil, err
	}

	reachesAudio := propagateAudioReachability(transformed)

	bundleHasAudio, bundleHasPrecomp, bundleHasStateful := false, false, false
	for p, tf := range transformed {
		bundleHasAudio = bundleHasAudio || reachesAudio[p]
		bundleHasPrecomp = bundleHasPrecomp || (!tf.isJSON && moduleMayNeedPrecomp(tf.code))
		bundleHasStateful = bundleHasStateful || (!tf.isJSON && moduleUsesStatefulUI(tf.code))
	}

	compiled := make(map[string]*moejs.Module, len(transformed))
	compileFile := func(absPath string) (*moejs.Module, error) {
		if m, ok := compiled[absPath]; ok {
			return m, nil
		}
		var code string
		if tf, ok := transformed[absPath]; ok {
			code = tf.code
			if !tf.isJSON && !reachesAudio[absPath] {
				code = appendNoAudioTags(code)
			}
		} else {
			srcBytes, err := os.ReadFile(absPath)
			if err != nil {
				return nil, fmt.Errorf("anonmotion: read %s: %w", absPath, err)
			}
			if code, _, err = transformToJS(absPath, string(srcBytes)); err != nil {
				return nil, err
			}
			files = append(files, absPath)
		}
		m, err := moejs.Compile(absPath, code)
		if err != nil {
			return nil, fmt.Errorf("anonmotion: moejs compile %s failed: %w", absPath, err)
		}
		compiled[absPath] = m
		return m, nil
	}

	entryMod, err := compileFile(absEntry)
	if err != nil {
		return nil, err
	}
	linked, err := moejs.Link(entryMod, func(referrer moejs.Referrer, specifier string) (*moejs.Module, error) {
		if m, ok, err := resolveStdlib(referrer, specifier); ok {
			return m, err
		}
		if !isRelativeSpec(specifier) {
			return nil, fmt.Errorf("anonmotion: unsupported bare module specifier %q (use an AnonMotion stdlib module like %q, %q, %q, or a relative path)", specifier, "@anonmotion/core", "@anonmotion/effects", "@anonmotion/shader")
		}
		baseDir := rootDir
		if referrer != nil && referrer.Name() != "" && !stdlib.IsStdlibModule(referrer.Name()) {
			baseDir = filepath.Dir(referrer.Name())
		}
		target, err := resolveLocalPath(baseDir, specifier)
		if err != nil {
			return nil, err
		}
		return compileFile(target)
	})
	if err != nil {
		return nil, fmt.Errorf("anonmotion: link %s: %w", absEntry, err)
	}
	var entryExports []string
	if entryTF, ok := transformed[absEntry]; ok && !entryTF.isJSON {
		entryExports = extractExportNames(entryTF.code)
	}
	fileSet := make(map[string]struct{}, len(files))
	for _, f := range files {
		fileSet[f] = struct{}{}
	}
	bundle := &LoadedBundle{
		EntryPath: absEntry, RootDir: rootDir, Module: linked,
		EntryExports: entryExports, files: files, fileSet: fileSet, compiled: compiled,
	}
	bundle.hasAudio.Store(bundleHasAudio)
	bundle.hasPrecompWork.Store(bundleHasPrecomp)
	bundle.hasStatefulUI.Store(bundleHasStateful)
	bundle.Importer = &moejs.Importer{
		Resolve: func(referrer moejs.Referrer, specifier string) (*moejs.Module, error) {
			if m, ok, err := resolveStdlib(referrer, specifier); ok {
				return m, err
			}
			if !isRelativeSpec(specifier) {
				return nil, fmt.Errorf("anonmotion: unsupported bare module specifier %q (use an AnonMotion stdlib module like %q, %q, %q, or a relative path)", specifier, "@anonmotion/core", "@anonmotion/effects", "@anonmotion/shader")
			}
			baseDir := bundle.RootDir
			if referrer != nil && referrer.Name() != "" && !stdlib.IsStdlibModule(referrer.Name()) {
				baseDir = filepath.Dir(referrer.Name())
			}
			target, err := resolveLocalPath(baseDir, specifier)
			if err != nil {
				return nil, err
			}
			return bundle.loadDynamicModule(target)
		},
	}
	return bundle, nil
}

// LoadModuleSource compiles and links an in-memory TSX/TS source string.
func LoadModuleSource(name, source string) (*LoadedBundle, error) {
	code, isJSON, err := transformToJS(name, source)
	if err != nil {
		return nil, err
	}
	var entryExports []string
	if !isJSON {
		entryExports = extractExportNames(code)
	}
	hasAudio := !isJSON && moduleDirectlyTouchesAudio(code)
	hasPrecomp := !isJSON && moduleMayNeedPrecomp(code)
	hasStateful := !isJSON && moduleUsesStatefulUI(code)
	if !isJSON && !hasAudio {
		code = appendNoAudioTags(code)
	}
	entryMod, err := moejs.Compile(name, code)
	if err != nil {
		return nil, fmt.Errorf("anonmotion: moejs compile %s failed: %w", name, err)
	}
	linked, err := moejs.Link(entryMod, func(referrer moejs.Referrer, specifier string) (*moejs.Module, error) {
		if m, ok, err := resolveStdlib(referrer, specifier); ok {
			return m, err
		}
		return nil, fmt.Errorf("anonmotion: cannot resolve %q in memory source", specifier)
	})
	if err != nil {
		return nil, fmt.Errorf("anonmotion: link %s: %w", name, err)
	}
	bundle := &LoadedBundle{
		EntryPath: name, RootDir: ".", Module: linked, EntryExports: entryExports,
		Importer: &moejs.Importer{
			Resolve: func(referrer moejs.Referrer, specifier string) (*moejs.Module, error) {
				if m, ok, err := resolveStdlib(referrer, specifier); ok {
					return m, err
				}
				return nil, fmt.Errorf("anonmotion: cannot resolve %q in memory source", specifier)
			},
		},
	}
	bundle.hasAudio.Store(hasAudio)
	bundle.hasPrecompWork.Store(hasPrecomp)
	bundle.hasStatefulUI.Store(hasStateful)
	return bundle, nil
}

func tryPruneProjectEntry(absEntry, compositionID string) (string, bool) {
	if compositionID == "" {
		return "", false
	}
	srcBytes, err := os.ReadFile(absEntry)
	if err != nil {
		return "", false
	}
	src := string(srcBytes)
	idPat, err := regexp.Compile(`\bid\s*(?:=|:)\s*["']` + regexp.QuoteMeta(compositionID) + `["']`)
	if err != nil || idPat.MatchString(src) {
		return "", false
	}
	jsCode, isJSON, err := transformToJS(absEntry, src)
	if err != nil || isJSON {
		return "", false
	}
	baseDir := filepath.Dir(absEntry)
	var matchedSpec string
	matchCount := 0
	for _, spec := range extractImportSpecifiers(jsCode) {
		if !isRelativeSpec(spec) {
			continue
		}
		target, err := resolveLocalPath(baseDir, spec)
		if err != nil {
			continue
		}
		if tb, err := os.ReadFile(target); err == nil {
			tsrc := string(tb)
			if idPat.MatchString(tsrc) && strings.Contains(tsrc, "export default") {
				matchedSpec = spec
				matchCount++
				if matchCount > 1 {
					return "", false
				}
			}
		}
	}
	if matchCount != 1 {
		return "", false
	}
	return fmt.Sprintf("import __amTargetComp from %q;\nexport default __amTargetComp;\n", matchedSpec), true
}

var reStatefulUI = regexp.MustCompile(`\b(?:transition|contentTransition|pose|motion)\s*:`)

func moduleMayNeedPrecomp(jsCode string) bool {
	return strings.Contains(jsCode, "Canvas") || strings.Contains(jsCode, "PixelCanvas") || strings.Contains(jsCode, "Video")
}

func moduleUsesStatefulUI(jsCode string) bool {
	return reStatefulUI.MatchString(jsCode)
}

func transformToJS(filename, source string) (code string, isJSON bool, err error) {
	if strings.EqualFold(filepath.Ext(filename), ".json") {
		return "export default " + strings.TrimSpace(source) + ";\n", true, nil
	}
	loader := loaderForFile(filename)
	code, err = esbuildTransform(filename, source, loader, api.FormatESModule)
	if err != nil {
		return "", false, fmt.Errorf("anonmotion: %w", err)
	}
	if code, err = amshader.TransformJSShaders(filename, code); err != nil {
		return "", false, fmt.Errorf("anonmotion: %w", err)
	}
	return code, false, nil
}

var (
	reImportFromClause = regexp.MustCompile(`(?m)^(?:import|export)\s+([\s\S]*?)\s+from\s+["']([^"']+)["']`)
	reBareImport       = regexp.MustCompile(`(?m)^import\s+["']([^"']+)["']`)
	reAudioIdent       = regexp.MustCompile(`\b(?:audio|Audio|Video)\b`)
	reExportDecl       = regexp.MustCompile(`(?m)^export\s+(?:default\s+)?(?:async\s+)?(?:function|const|let|var|class)\s+([A-Za-z_$][A-Za-z0-9_$]*)`)
	reExportList       = regexp.MustCompile(`(?m)^export\s*\{([^}]+)\}\s*;?\s*$`)
	audioStdlibMods    = []string{"anonmotion", "@anonmotion/core", "anonmotion/core", "@anonmotion/ui", "anonmotion/ui"}
)

func extractImportSpecifiers(jsCode string) []string {
	var specs []string
	seen := make(map[string]struct{})
	add := func(s string) {
		if _, ok := seen[s]; !ok {
			seen[s] = struct{}{}
			specs = append(specs, s)
		}
	}
	for _, m := range reImportFromClause.FindAllStringSubmatch(jsCode, -1) {
		add(m[2])
	}
	for _, m := range reBareImport.FindAllStringSubmatch(jsCode, -1) {
		add(m[1])
	}
	return specs
}

func moduleDirectlyTouchesAudio(jsCode string) bool {
	if strings.Contains(jsCode, "__am") || strings.Contains(jsCode, "globalThis") {
		return true
	}
	for _, m := range reImportFromClause.FindAllStringSubmatch(jsCode, -1) {
		if info, ok := stdlib.Resolve(m[2]); ok && slices.Contains(audioStdlibMods, info.Canonical) {
			if strings.Contains(m[1], "*") || reAudioIdent.MatchString(m[1]) {
				return true
			}
		}
	}
	return false
}

func scanExportIdentifiers(jsCode string, useExportAlias bool) []string {
	var names []string
	seen := make(map[string]struct{})
	add := func(name string) {
		if name = strings.TrimSpace(name); name != "" && name != "default" {
			if _, ok := seen[name]; !ok {
				seen[name] = struct{}{}
				names = append(names, name)
			}
		}
	}
	for _, m := range reExportDecl.FindAllStringSubmatch(jsCode, -1) {
		add(m[1])
	}
	for _, m := range reExportList.FindAllStringSubmatch(jsCode, -1) {
		for _, part := range strings.Split(m[1], ",") {
			if fields := strings.Fields(part); len(fields) > 0 {
				if useExportAlias && len(fields) >= 3 && fields[1] == "as" {
					add(fields[2])
				} else {
					add(fields[0])
				}
			}
		}
	}
	return names
}

func extractExportNames(jsCode string) []string {
	return scanExportIdentifiers(jsCode, true)
}

func appendNoAudioTags(jsCode string) string {
	names := scanExportIdentifiers(jsCode, false)
	if len(names) == 0 {
		return jsCode
	}
	var b strings.Builder
	b.Grow(len(jsCode) + len(names)*64)
	b.WriteString(jsCode)
	b.WriteByte('\n')
	for _, name := range names {
		fmt.Fprintf(&b, "try { if (typeof %s === \"function\") %s.__amNoAudio = true; } catch {}\n", name, name)
	}
	return b.String()
}

func formatEsbuildErrors(errs []api.Message) string {
	parts := make([]string, len(errs))
	for i, e := range errs {
		if e.Location != nil {
			parts[i] = fmt.Sprintf("%s:%d:%d: %s", e.Location.File, e.Location.Line, e.Location.Column, e.Text)
		} else {
			parts[i] = e.Text
		}
	}
	return strings.Join(parts, "\n")
}

func loaderForFile(filename string) api.Loader {
	switch strings.ToLower(filepath.Ext(filename)) {
	case ".ts":
		return api.LoaderTS
	case ".jsx":
		return api.LoaderJSX
	case ".js", ".mjs":
		return api.LoaderJS
	default:
		return api.LoaderTSX
	}
}

func resolveLocalPath(baseDir, specifier string) (string, error) {
	raw := filepath.Join(baseDir, filepath.FromSlash(specifier))
	for _, suffix := range [...]string{"", ".tsx", ".ts", ".jsx", ".js", ".json"} {
		if info, err := os.Stat(raw + suffix); err == nil && !info.IsDir() {
			return filepath.Abs(raw + suffix)
		}
	}
	for _, ext := range [...]string{".tsx", ".ts", ".jsx", ".js"} {
		c := filepath.Join(raw, "index"+ext)
		if info, err := os.Stat(c); err == nil && !info.IsDir() {
			return filepath.Abs(c)
		}
	}
	return "", fmt.Errorf("anonmotion: module %q not found from %s", specifier, baseDir)
}
