package engine

import (
	"errors"
	"fmt"
	"math"
	"time"

	"github.com/MoeForge/moejs"
	"github.com/MoeForge/moejs/engine"
	"github.com/egoist/mygo/style"
	"github.com/egoist/mygo/ui"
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
	v := moejs.Arg(args, i)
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
	v := moejs.Arg(args, i)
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
	v := moejs.Arg(args, i)
	if v.IsNullish() {
		return def
	}
	s, err := r.ToString(v)
	if err != nil {
		return def
	}
	return s.GoString()
}

func argColor(r *engine.Realm, args []engine.Value, i int) (style.Color, error) {
	cs, err := r.ToString(moejs.Arg(args, i))
	if err != nil {
		return style.Color{}, err
	}
	return parseColor(cs.GoString())
}

func argRect(r *engine.Realm, args []engine.Value, i int) ui.Rect {
	return ui.Rect{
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

func scaleColorAlpha(c style.Color, alpha float64) style.Color {
	if alpha >= 0.9999 {
		return c
	}
	if alpha <= 0 {
		return style.RGBA(0, 0, 0, 0)
	}
	s := c.SRGB()
	return style.RGBA(s.R, s.G, s.B, (float32(s.A)/255.0)*float32(alpha))
}

func parseShadowMap(m map[string]any, alpha float64) (ox, oy, blur float32, col style.Color, ok bool) {
	cs, _ := asString(m["color"])
	if cs == "" {
		return 0, 0, 0, style.Color{}, false
	}
	sc, err := parseColor(cs)
	if err != nil {
		return 0, 0, 0, style.Color{}, false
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
	return float32(x), float32(y), float32(b), scaleColorAlpha(sc, alpha), true
}

func parseGradientStopsAlpha(raw any, alpha float64, strict bool) ([]ui.GradientStop, error) {
	list, ok := raw.([]any)
	if !ok {
		return nil, nil
	}
	out := make([]ui.GradientStop, 0, len(list))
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
		out = append(out, ui.GradientStop{Color: scaleColorAlpha(col, alpha), At: float32(pos)})
	}
	return out, nil
}
