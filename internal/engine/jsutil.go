package engine

import (
	"errors"
	"fmt"
	"math"
	"time"

	hk "github.com/AnonTokyoLabs/haruhikage"
	"github.com/AnonTokyoLabs/haruhikage/math/geom"
	"github.com/MoeForge/moejs"
	"github.com/MoeForge/moejs/engine"
)

func guardedFunc(alive *bool, errMsg string, fn func(*engine.Realm, []engine.Value) (engine.Value, error)) any {
	return moejs.NativeFunc(func(r *engine.Realm, _ engine.Value, args []engine.Value) (engine.Value, error) {
		if !*alive {
			return moejs.Undefined(), errors.New(errMsg)
		}
		return fn(r, args)
	})
}

func guardedVoid(alive *bool, errMsg string, fn func(*engine.Realm, []engine.Value) error) any {
	return guardedFunc(alive, errMsg, func(r *engine.Realm, args []engine.Value) (engine.Value, error) {
		return moejs.Undefined(), fn(r, args)
	})
}

func argNum(r *engine.Realm, args []engine.Value, i int, def float64) float64 {
	if i < 0 || i >= len(args) {
		return def
	}
	v := args[i]
	if v.IsNumber() {
		n := v.AsNumber()
		if math.IsNaN(n) {
			return def
		}
		return n
	}
	if v.IsNullish() {
		return def
	}
	n, err := r.ToNumber(v)
	if err != nil || math.IsNaN(n) {
		return def
	}
	return n
}

func argF32(r *engine.Realm, args []engine.Value, i int, def float32) float32 {
	return float32(argNum(r, args, i, float64(def)))
}

func argInt(r *engine.Realm, args []engine.Value, i int, def int) int {
	if i < 0 || i >= len(args) {
		return def
	}
	v := args[i]
	if v.IsNumber() {
		n := v.AsNumber()
		if math.IsNaN(n) {
			return def
		}
		return int(math.Round(n))
	}
	if v.IsNullish() {
		return def
	}
	n, err := r.ToNumber(v)
	if err != nil || math.IsNaN(n) {
		return def
	}
	return int(math.Round(n))
}

func argStr(r *engine.Realm, args []engine.Value, i int, def string) string {
	if i < 0 || i >= len(args) {
		return def
	}
	v := args[i]
	if v.IsString() {
		return v.AsString().GoString()
	}
	if v.IsNullish() {
		return def
	}
	s, err := r.ToString(v)
	if err != nil {
		return def
	}
	return s.GoString()
}

func argColor(r *engine.Realm, args []engine.Value, i int) (hk.Color, error) {
	if i >= 0 && i < len(args) && args[i].IsString() {
		return parseColor(args[i].AsString().GoString())
	}
	cs, err := r.ToString(moejs.Arg(args, i))
	if err != nil {
		return hk.Color{}, err
	}
	return parseColor(cs.GoString())
}

// argColorCached parses a color argument using a per-workerVM last-seen
// *engine.String pointer and string cache, eliminating repeated GoString and
// CSS parsing when loops emit many segments in the same color.
func (vm *workerVM) argColorCached(r *engine.Realm, args []engine.Value, i int) (hk.Color, error) {
	if i >= 0 && i < len(args) && args[i].IsString() {
		sp := args[i].AsString()
		if sp == vm.lastColorJS && sp != nil {
			return vm.lastColor, nil
		}
		s := sp.GoString()
		if s == vm.lastColorStr && s != "" {
			vm.lastColorJS = sp
			return vm.lastColor, nil
		}
		col, err := parseColor(s)
		if err == nil && s != "" {
			vm.lastColorJS, vm.lastColorStr, vm.lastColor = sp, s, col
		}
		return col, err
	}
	return argColor(r, args, i)
}

func argRect(r *engine.Realm, args []engine.Value, i int) geom.Rect {
	return geom.Rect{
		X: argF32(r, args, i, 0),
		Y: argF32(r, args, i+1, 0),
		W: argF32(r, args, i+2, 0),
		H: argF32(r, args, i+3, 0),
	}
}

func propFloatOr(r *engine.Realm, o *engine.Object, key string, def float64) float64 {
	if v, ok := propFloat(r, o, engine.InternKey(key)); ok {
		return v
	}
	return def
}

func propIntOr(r *engine.Realm, o *engine.Object, key string, def int) int {
	if v, ok := propInt(r, o, engine.InternKey(key)); ok {
		return v
	}
	return def
}

func propStrOr(r *engine.Realm, o *engine.Object, key string, def string) string {
	if v, ok := propString(r, o, engine.InternKey(key)); ok {
		return v
	}
	return def
}

func propBoolOr(r *engine.Realm, o *engine.Object, key string, def bool) bool {
	if v, ok := propBool(r, o, engine.InternKey(key)); ok {
		return v
	}
	return def
}

func propDurMs(r *engine.Realm, o *engine.Object, key string, def time.Duration) time.Duration {
	if v, ok := propFloat(r, o, engine.InternKey(key)); ok && v > 0 {
		return time.Duration(v * float64(time.Millisecond))
	}
	return def
}

func newJSObj(r *engine.Realm, fields map[string]engine.Value) engine.Value {
	obj := r.NewObject()
	for k, v := range fields {
		_ = obj.SetProp(r, engine.InternKey(k), v)
	}
	return engine.ObjectValue(obj)
}

func jsSlice[T any](r *engine.Realm, v engine.Value, conv func(*engine.Realm, engine.Value) (T, error)) ([]T, error) {
	if !v.IsObject() {
		return nil, fmt.Errorf("expected array")
	}
	o := v.AsObject()
	n, err := r.LengthOfArrayLike(o)
	if err != nil {
		return nil, err
	}
	out := make([]T, n)
	for i := range n {
		iv, err := o.Get(r, engine.IndexKey(uint32(i)), v)
		if err != nil {
			return nil, err
		}
		out[i], err = conv(r, iv)
		if err != nil {
			return nil, err
		}
	}
	return out, nil
}

func parseShadowMap(m map[string]any, alpha float64) (ox, oy, blur float32, col hk.Color, ok bool) {
	cs, _ := asString(m["color"])
	if cs == "" {
		return 0, 0, 0, hk.Color{}, false
	}
	sc, err := parseColor(cs)
	if err != nil {
		return 0, 0, 0, hk.Color{}, false
	}
	x, hasOX := asFloat(m["ox"])
	if !hasOX {
		x, _ = asFloat(m["x"])
	}
	y, hasOY := asFloat(m["oy"])
	if !hasOY {
		y, _ = asFloat(m["y"])
	}
	b, _ := asFloat(m["blur"])
	return float32(x), float32(y), float32(b), sc.Alpha(float32(alpha)), true
}

func parseGradientStopsAlpha(raw any, alpha float64, strict bool) ([]hk.GradientStop, error) {
	list, ok := raw.([]any)
	if !ok {
		return nil, nil
	}
	out := make([]hk.GradientStop, 0, len(list))
	for _, item := range list {
		m, ok := item.(map[string]any)
		if !ok {
			continue
		}
		cs, _ := asString(m["color"])
		col, err := parseColor(cs)
		if err != nil {
			if strict {
				return nil, err
			}
			continue
		}
		pos, _ := asFloat(m["at"])
		if _, hasPos := m["position"]; hasPos {
			pos, _ = asFloat(m["position"])
		}
		out = append(out, hk.GradientStop{Color: col.Alpha(float32(alpha)), At: float32(pos)})
	}
	return out, nil
}
