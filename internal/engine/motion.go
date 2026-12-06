package engine

import (
	"errors"
	"fmt"
	"time"

	"github.com/MoeForge/moejs"
	"github.com/MoeForge/moejs/engine"
	"github.com/egoist/mygo/ui"
)

// matchID is a private typed key for ui.ElementTransition.Match (per mygo-motion skill:
// "Use a value of a type of your own").
type matchID string

const motionExpiredErr = "anonmotion: element handle used after motion() callback returned"

func parseAnimField(r *engine.Realm, o *engine.Object, allowInline bool) *ui.Animation {
	if av, ok := propVal(r, o, engine.InternKey("animation")); ok {
		a := parseAnimationVal(r, av)
		return &a
	}
	if sp, ok := propVal(r, o, engine.InternKey("spring")); ok {
		a := parseAnimationVal(r, sp)
		return &a
	}
	if allowInline {
		if _, ok := propVal(r, o, keyDurationMs); ok {
			a := parseAnimationObj(r, o)
			return &a
		}
	}
	return nil
}

func applyTransitionProp(r *engine.Realm, el ui.Element, o *engine.Object) {
	tr := ui.ElementTransition{
		Duration:     propDurMs(r, o, "durationMs", 0),
		ExitDuration: propDurMs(r, o, "exitDurationMs", 0),
		ExitDelay:    propDurMs(r, o, "exitDelayMs", 0),
		Animation:    parseAnimField(r, o, false),
		Position:     propBoolOr(r, o, "position", false),
		Size:         propBoolOr(r, o, "size", false),
		Colors:       propBoolOr(r, o, "colors", false),
		Shadows:      propBoolOr(r, o, "shadows", false),
		Width:        propBoolOr(r, o, "width", false),
		Height:       propBoolOr(r, o, "height", false),
		AfterExits:   propBoolOr(r, o, "afterExits", false),
		Fly:          propBoolOr(r, o, "fly", false),
		ScaleContent: propBoolOr(r, o, "scaleContent", false),
	}
	if ev, ok := propVal(r, o, keyEase); ok {
		tr.Ease, _ = parseEasingVal(r, ev)
	}
	if ev, ok := propVal(r, o, engine.InternKey("exitEase")); ok {
		tr.ExitEase, _ = parseEasingVal(r, ev)
	}
	if em, ok := propVal(r, o, engine.InternKey("enter")); ok && em.IsObject() {
		mo := parseMotionObj(r, em.AsObject())
		tr.Enter = &mo
	}
	if em, ok := propVal(r, o, engine.InternKey("exit")); ok && em.IsObject() {
		mo := parseMotionObj(r, em.AsObject())
		tr.Exit = &mo
	}
	if id := propStrOr(r, o, "match", ""); id != "" {
		tr.Match = matchID(id)
	}
	el.Transition(tr)
}

func parseMotionObj(r *engine.Realm, o *engine.Object) ui.Motion {
	return ui.Motion{
		X:        float32(propFloatOr(r, o, "x", 0)),
		Y:        float32(propFloatOr(r, o, "y", 0)),
		XPercent: float32(propFloatOr(r, o, "xPercent", 0)),
		YPercent: float32(propFloatOr(r, o, "yPercent", 0)),
		Opacity:  float32(propFloatOr(r, o, "opacity", 0)),
		Collapse: propBoolOr(r, o, "collapse", false),
		Scale:    float32(propFloatOr(r, o, "scale", 0)),
		Rotate:   float32(propFloatOr(r, o, "rotate", 0)),
		Blur:     float32(propFloatOr(r, o, "blur", 0)),
	}
}

func applyContentTransitionProp(r *engine.Realm, el ui.Element, o *engine.Object) {
	el.ContentTransition(ui.ContentTransition{
		Morph:     propBoolOr(r, o, "morph", false),
		Numeric:   propBoolOr(r, o, "numeric", false),
		Down:      propBoolOr(r, o, "down", false),
		Animation: parseAnimField(r, o, true),
	})
}

func applyPoseProp(r *engine.Realm, el ui.Element, o *engine.Object) {
	pose := ui.Pose{
		X:        float32(propFloatOr(r, o, "x", 0)),
		Y:        float32(propFloatOr(r, o, "y", 0)),
		XPercent: float32(propFloatOr(r, o, "xPercent", 0)),
		YPercent: float32(propFloatOr(r, o, "yPercent", 0)),
		Scale:    float32(propFloatOr(r, o, "scale", 0)),
		Rotate:   float32(propFloatOr(r, o, "rotate", 0)),
		Fade:     float32(propFloatOr(r, o, "fade", 0)),
	}
	anim := ui.Snappy
	if a := parseAnimField(r, o, true); a != nil {
		anim = *a
	}
	el.AnimatePose(pose, anim)
}

type repeatOpts struct {
	run               uint64
	repeat            int
	alternate         bool
	delay, repDelay   time.Duration
	nonMotion         bool
}

func parseRepeatOpts(r *engine.Realm, o *engine.Object) repeatOpts {
	var ro repeatOpts
	if run, ok := propInt(r, o, engine.InternKey("run")); ok && run >= 0 {
		ro.run = uint64(run)
	}
	if rv, ok := propVal(r, o, engine.InternKey("repeat")); ok {
		if rv.IsString() && rv.AsString().GoString() == "forever" {
			ro.repeat = ui.RepeatForever
		} else if rep, err := r.ToNumber(rv); err == nil {
			ro.repeat = int(rep)
		}
	}
	ro.alternate = propBoolOr(r, o, "alternate", false)
	ro.delay = propDurMs(r, o, "delayMs", 0)
	ro.repDelay = propDurMs(r, o, "repeatDelayMs", 0)
	ro.nonMotion = propBoolOr(r, o, "nonMotion", false)
	return ro
}

// runMotionCallback executes motion={(el) => stylePatch} with a strictly
// frame-scoped Element handle. Once the callback returns, the handle expires
// immediately so JS can never dereference a stale ui.Element across frames.
func runMotionCallback(vm *workerVM, el ui.Element, fn engine.Value) error {
	alive := true
	defer func() { alive = false }()
	g := func(fn func(*engine.Realm, []engine.Value) (engine.Value, error)) any {
		return guardedFunc(&alive, motionExpiredErr, fn)
	}

	api := map[string]any{
		"animateTo": g(func(r *engine.Realm, args []engine.Value) (engine.Value, error) {
			keyStr, err := r.ToString(moejs.Arg(args, 0))
			if err != nil {
				return moejs.Undefined(), err
			}
			target, err := r.ToNumber(moejs.Arg(args, 1))
			if err != nil {
				return moejs.Undefined(), err
			}
			anim := ui.Snappy
			if aVal := moejs.Arg(args, 2); !aVal.IsNullish() {
				anim = parseAnimationVal(r, aVal)
			}
			return moejs.Number(float64(el.AnimateTo(keyStr.GoString(), float32(target), anim))), nil
		}),

		"spring": g(func(r *engine.Realm, args []engine.Value) (engine.Value, error) {
			keyStr, err := r.ToString(moejs.Arg(args, 0))
			if err != nil {
				return moejs.Undefined(), err
			}
			target, err := r.ToNumber(moejs.Arg(args, 1))
			if err != nil {
				return moejs.Undefined(), err
			}
			sp := ui.Snappy.Spring
			if oVal := moejs.Arg(args, 2); oVal.IsObject() {
				sp = parseSpringObj(r, oVal.AsObject(), sp)
			} else if oVal.IsString() {
				sp = presetSpring(oVal.AsString().GoString())
			}
			return moejs.Number(float64(el.Spring(keyStr.GoString(), float32(target), sp))), nil
		}),

		"animateColor": g(func(r *engine.Realm, args []engine.Value) (engine.Value, error) {
			keyStr, err := r.ToString(moejs.Arg(args, 0))
			if err != nil {
				return moejs.Undefined(), err
			}
			targetCol, err := argColor(r, args, 1)
			if err != nil {
				return moejs.Undefined(), err
			}
			anim := ui.Animation{Duration: 250 * time.Millisecond, Ease: ui.EaseOut, Oklab: true}
			if aVal := moejs.Arg(args, 2); !aVal.IsNullish() {
				anim = parseAnimationVal(r, aVal)
			}
			return moejs.String(formatColor(el.AnimateColor(keyStr.GoString(), targetCol, anim))), nil
		}),

		"keyframes": g(func(r *engine.Realm, args []engine.Value) (engine.Value, error) {
			keyStr, err := r.ToString(moejs.Arg(args, 0))
			if err != nil {
				return moejs.Undefined(), err
			}
			kfArg := moejs.Arg(args, 1)
			if !kfArg.IsObject() {
				return moejs.Undefined(), errors.New("keyframes() requires a non-empty array of { atMs, value, ease? }")
			}
			arr := kfArg.AsObject()
			n, err := r.LengthOfArrayLike(arr)
			if err != nil || n == 0 {
				return moejs.Undefined(), errors.New("keyframes() requires a non-empty array of { atMs, value, ease? }")
			}
			kfs := make([]ui.Keyframe, n)
			var prev time.Duration = -1
			for i := range n {
				iv, err := arr.Get(r, engine.IndexKey(uint32(i)), kfArg)
				if err != nil || !iv.IsObject() {
					return moejs.Undefined(), fmt.Errorf("keyframes[%d] must be an object", i)
				}
				ko := iv.AsObject()
				at := time.Duration(propFloatOr(r, ko, "atMs", 0) * float64(time.Millisecond))
				if i == 0 && at != 0 {
					return moejs.Undefined(), errors.New("keyframes[0].atMs must be 0")
				}
				if i > 0 && at <= prev {
					return moejs.Undefined(), fmt.Errorf("keyframes[%d].atMs must strictly increase", i)
				}
				prev = at
				var ease ui.Easing
				if ev, ok := propVal(r, ko, keyEase); ok {
					ease, _ = parseEasingVal(r, ev)
				}
				kfs[i] = ui.Keyframe{At: at, Value: float32(propFloatOr(r, ko, "value", 0)), Ease: ease}
			}

			var ko ui.KeyframeOptions
			if oVal := moejs.Arg(args, 2); oVal.IsObject() {
				ro := parseRepeatOpts(r, oVal.AsObject())
				ko = ui.KeyframeOptions{
					Run: ro.run, Repeat: ro.repeat, Alternate: ro.alternate,
					Delay: ro.delay, RepeatDelay: ro.repDelay, NonMotion: ro.nonMotion,
				}
			}
			return moejs.Number(float64(el.Keyframes(keyStr.GoString(), kfs, ko))), nil
		}),

		"timeline": g(func(r *engine.Realm, args []engine.Value) (engine.Value, error) {
			keyStr, err := r.ToString(moejs.Arg(args, 0))
			if err != nil {
				return moejs.Undefined(), err
			}
			var to ui.TimelineOptions
			if oVal := moejs.Arg(args, 1); oVal.IsObject() {
				om := oVal.AsObject()
				ro := parseRepeatOpts(r, om)
				to = ui.TimelineOptions{
					Run: ro.run, Repeat: ro.repeat, Alternate: ro.alternate,
					Delay: ro.delay, RepeatDelay: ro.repDelay, NonMotion: ro.nonMotion,
					Paused:  propBoolOr(r, om, "paused", false),
					Reverse: propBoolOr(r, om, "reverse", false),
				}
				if seekMs, ok := propFloat(r, om, engine.InternKey("seekMs")); ok {
					d := time.Duration(seekMs * float64(time.Millisecond))
					to.Seek = &d
				} else if prog, ok := propFloat(r, om, keyProgress); ok {
					p := float32(prog)
					to.Progress = &p
				}
			}
			return makeTimelineJS(vm, el.Timeline(keyStr.GoString(), to), &alive)
		}),

		"settled": g(func(r *engine.Realm, args []engine.Value) (engine.Value, error) {
			k, err := r.ToString(moejs.Arg(args, 0))
			if err != nil {
				return moejs.Undefined(), err
			}
			return moejs.Bool(el.Settled(k.GoString())), nil
		}),

		"arrived": g(func(r *engine.Realm, args []engine.Value) (engine.Value, error) {
			k, err := r.ToString(moejs.Arg(args, 0))
			if err != nil {
				return moejs.Undefined(), err
			}
			return moejs.Bool(el.Arrived(k.GoString())), nil
		}),

		"transitioning": g(func(_ *engine.Realm, _ []engine.Value) (engine.Value, error) {
			return moejs.Bool(el.Transitioning()), nil
		}),
	}

	elVal, err := vm.rt.FromGo(api)
	if err != nil {
		return err
	}
	patch, err := vm.rt.CallFunction(fn, moejs.Undefined(), elVal)
	if err != nil {
		return err
	}
	if patch.IsObject() {
		return applyPropsLoop(vm.rt.Realm(), el, patch.AsObject(), false, nil)
	}
	return nil
}

func makeTimelineJS(vm *workerVM, tl *ui.Timeline, alive *bool) (engine.Value, error) {
	g := func(fn func(*engine.Realm, []engine.Value) (engine.Value, error)) any {
		return guardedFunc(alive, motionExpiredErr, fn)
	}
	return vm.rt.FromGo(map[string]any{
		"tween": g(func(r *engine.Realm, args []engine.Value) (engine.Value, error) {
			twVal := moejs.Arg(args, 0)
			if !twVal.IsObject() {
				return moejs.Undefined(), errors.New("timeline.tween() expects { from, to, durationMs, ease? }")
			}
			tm := twVal.AsObject()
			durMs := propFloatOr(r, tm, "durationMs", 0)
			if durMs < 0 {
				return moejs.Undefined(), errors.New("timeline.tween durationMs must not be negative")
			}
			var ease ui.Easing
			if ev, ok := propVal(r, tm, keyEase); ok {
				ease, _ = parseEasingVal(r, ev)
			}
			tw := ui.Tween{
				From:     float32(propFloatOr(r, tm, "from", 0)),
				To:       float32(propFloatOr(r, tm, "to", 0)),
				Duration: time.Duration(durMs * float64(time.Millisecond)),
				Ease:     ease,
			}
			return moejs.Number(float64(tl.Tween(tw, parsePlacementArg(r, moejs.Arg(args, 1))...))), nil
		}),
		"label": guardedVoid(alive, motionExpiredErr, func(r *engine.Realm, args []engine.Value) error {
			name, err := r.ToString(moejs.Arg(args, 0))
			if err != nil {
				return err
			}
			tl.Label(name.GoString(), parsePlacementArg(r, moejs.Arg(args, 1))...)
			return nil
		}),
		"progress":   g(func(_ *engine.Realm, _ []engine.Value) (engine.Value, error) { return moejs.Number(float64(tl.Progress())), nil }),
		"timeMs":     g(func(_ *engine.Realm, _ []engine.Value) (engine.Value, error) { return moejs.Number(float64(tl.Time()) / float64(time.Millisecond)), nil }),
		"durationMs": g(func(_ *engine.Realm, _ []engine.Value) (engine.Value, error) { return moejs.Number(float64(tl.Duration()) / float64(time.Millisecond)), nil }),
		"settled":    g(func(_ *engine.Realm, _ []engine.Value) (engine.Value, error) { return moejs.Bool(tl.Settled()), nil }),
		"arrived":    g(func(_ *engine.Realm, _ []engine.Value) (engine.Value, error) { return moejs.Bool(tl.Arrived()), nil }),
	})
}

func parsePlacementArg(r *engine.Realm, v engine.Value) []ui.Placement {
	if !v.IsObject() {
		return nil
	}
	pm := v.AsObject()
	if ms, ok := propFloat(r, pm, engine.InternKey("afterPreviousMs")); ok {
		return []ui.Placement{ui.AfterPrevious(time.Duration(ms * float64(time.Millisecond)))}
	}
	if ms, ok := propFloat(r, pm, engine.InternKey("withPreviousMs")); ok {
		return []ui.Placement{ui.WithPrevious(time.Duration(ms * float64(time.Millisecond)))}
	}
	if lbl := propStrOr(r, pm, "atLabel", ""); lbl != "" {
		return []ui.Placement{ui.AtLabel(lbl, time.Duration(propFloatOr(r, pm, "offsetMs", 0)*float64(time.Millisecond)))}
	}
	if ms, ok := propFloat(r, pm, engine.InternKey("atMs")); ok {
		return []ui.Placement{ui.AtTime(time.Duration(ms * float64(time.Millisecond)))}
	}
	return nil
}
