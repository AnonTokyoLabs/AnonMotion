package engine

import (
	"errors"
	"fmt"
	"math"
	"time"

	"github.com/MoeForge/moejs"
	"github.com/MoeForge/moejs/engine"
	s "github.com/egoist/mygo/style"
	"github.com/egoist/mygo/ui"
)

// matchID is a private typed key for ui.Transition.Match.
type matchID string

const motionExpiredErr = "anonmotion: element handle used after motion() callback returned"

type motionValueState struct {
	from, to  float32
	startTime time.Duration
	anim      ui.Animation
	init      bool
}

type motionColorState struct {
	from, to  s.Color
	startTime time.Duration
	anim      ui.Animation
	init      bool
}

type motionStartEntry struct {
	startTime time.Duration
	run       uint64
}

func evalAnimProgress(anim ui.Animation, elapsed time.Duration) (float32, bool) {
	if anim.Delay > 0 {
		elapsed -= anim.Delay
		if elapsed <= 0 {
			return 0, false
		}
	}
	if anim.Duration > 0 {
		if elapsed >= anim.Duration {
			return 1, true
		}
		u := float32(elapsed) / float32(anim.Duration)
		if anim.Ease != nil {
			u = anim.Ease(u)
		}
		return u, false
	}
	sp := anim.Spring
	if sp == (ui.SpringOptions{}) {
		sp = ui.Snappy.Spring
	}
	settle := sp.SettleTime()
	if settle > 0 && elapsed >= settle {
		return 1, true
	}
	return float32(sp.Progress(elapsed)), false
}

func (st *motionValueState) eval(now time.Duration) (float32, bool) {
	if !st.init {
		return st.to, true
	}
	elapsed := now - st.startTime
	if elapsed < 0 {
		return st.from, false
	}
	u, done := evalAnimProgress(st.anim, elapsed)
	if done {
		return st.to, true
	}
	return st.from + (st.to-st.from)*u, false
}

func (st *motionColorState) eval(now time.Duration) (s.Color, bool) {
	if !st.init {
		return st.to, true
	}
	elapsed := now - st.startTime
	if elapsed < 0 {
		return st.from, false
	}
	u, done := evalAnimProgress(st.anim, elapsed)
	if done {
		return st.to, true
	}
	u = max(0, min(1, u))
	if st.anim.Oklab {
		return st.from.MixOklab(st.to, u), false
	}
	return st.from.Mix(st.to, u), false
}

func evalRepeatClock(elapsed, total time.Duration, repeat int, alternate bool, delay, repDelay time.Duration) (time.Duration, bool) {
	if total <= 0 {
		return 0, true
	}
	if delay > 0 {
		if elapsed < delay {
			return 0, false
		}
		elapsed -= delay
	}
	cycle := total + repDelay
	if cycle <= 0 {
		return total, true
	}
	if repeat == 0 {
		if elapsed >= total {
			return total, true
		}
		return elapsed, false
	}
	idx := int(elapsed / cycle)
	if repeat > 0 && idx > repeat {
		if alternate && repeat%2 == 1 {
			return 0, true
		}
		return total, true
	}
	rem := elapsed - time.Duration(idx)*cycle
	if rem > total {
		rem = total
	}
	if alternate && idx%2 == 1 {
		rem = total - rem
	}
	return rem, false
}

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

func motionStateAttrs(r *engine.Realm, o *engine.Object) []s.Attr {
	var attrs []s.Attr
	x := float32(propFloatOr(r, o, "x", 0))
	y := float32(propFloatOr(r, o, "y", 0))
	if x != 0 || y != 0 {
		attrs = append(attrs, s.Translate(x, y))
	}
	xp := float32(propFloatOr(r, o, "xPercent", 0))
	yp := float32(propFloatOr(r, o, "yPercent", 0))
	if xp != 0 || yp != 0 {
		attrs = append(attrs, s.TranslatePercent(xp, yp))
	}
	if op, ok := propFloat(r, o, engine.InternKey("opacity")); ok {
		attrs = append(attrs, s.Opacity(float32(op)))
	}
	if sc, ok := propFloat(r, o, engine.InternKey("scale")); ok && sc != 0 {
		attrs = append(attrs, s.Scale(float32(sc)))
	}
	if rot, ok := propFloat(r, o, engine.InternKey("rotate")); ok && rot != 0 {
		attrs = append(attrs, s.Rotate(float32(rot)))
	}
	if bl, ok := propFloat(r, o, engine.InternKey("blur")); ok && bl != 0 {
		attrs = append(attrs, s.Blur(float32(bl)))
	}
	return attrs
}

func applyTransitionProp(r *engine.Realm, el ui.Element, o *engine.Object) {
	anim := ui.Animation{Duration: 200 * time.Millisecond, Ease: ui.EaseOut}
	if a := parseAnimField(r, o, false); a != nil {
		anim = *a
	} else {
		if d := propDurMs(r, o, "durationMs", 0); d > 0 {
			anim.Duration = d
		}
		if ev, ok := propVal(r, o, keyEase); ok {
			if e, _ := parseEasingVal(r, ev); e != nil {
				anim.Ease = e
			}
		}
	}
	tr := &ui.Transition{
		Animation:    anim,
		ExitDuration: propDurMs(r, o, "exitDurationMs", 0),
		ExitDelay:    propDurMs(r, o, "exitDelayMs", 0),
		Position:     propBoolOr(r, o, "position", false),
		Size:         propBoolOr(r, o, "size", false),
		Colors:       propBoolOr(r, o, "colors", false),
		Shadow:       propBoolOr(r, o, "shadows", false),
		Width:        propBoolOr(r, o, "width", false),
		Height:       propBoolOr(r, o, "height", false),
		AfterExits:   propBoolOr(r, o, "afterExits", false),
		Fly:          propBoolOr(r, o, "fly", false),
		ScaleContent: propBoolOr(r, o, "scaleContent", false),
	}
	if !tr.Position && !tr.Size && !tr.Colors && !tr.Shadow && !tr.Width && !tr.Height {
		tr.Position, tr.Size, tr.Colors, tr.Shadow, tr.Opacity, tr.Pose = true, true, true, true, true, true
	}
	if ev, ok := propVal(r, o, engine.InternKey("exitEase")); ok {
		tr.ExitEase, _ = parseEasingVal(r, ev)
	}
	if id := propStrOr(r, o, "match", ""); id != "" {
		tr.Match = matchID(id)
	}
	attrs := []s.Attr{ui.Animate(tr)}
	if em, ok := propVal(r, o, engine.InternKey("enter")); ok && em.IsObject() {
		if ea := motionStateAttrs(r, em.AsObject()); len(ea) > 0 {
			attrs = append(attrs, s.Enter(ea...))
		}
	}
	if em, ok := propVal(r, o, engine.InternKey("exit")); ok && em.IsObject() {
		if ea := motionStateAttrs(r, em.AsObject()); len(ea) > 0 {
			attrs = append(attrs, s.Exit(ea...))
		}
	}
	el.Style(attrs...)
}

func applyContentTransitionProp(r *engine.Realm, el ui.Element, o *engine.Object) {
	var anim ui.Animation
	if a := parseAnimField(r, o, true); a != nil {
		anim = *a
	}
	el.ContentTransition(ui.ContentTransition{
		Morph:     propBoolOr(r, o, "morph", false),
		Numeric:   propBoolOr(r, o, "numeric", false),
		Animation: anim,
	})
}

func applyPoseProp(r *engine.Realm, el ui.Element, o *engine.Object) {
	pose := s.Transform{
		X:        float32(propFloatOr(r, o, "x", 0)),
		Y:        float32(propFloatOr(r, o, "y", 0)),
		XPercent: float32(propFloatOr(r, o, "xPercent", 0)),
		YPercent: float32(propFloatOr(r, o, "yPercent", 0)),
		Scale:    float32(propFloatOr(r, o, "scale", 0)),
		Rotate:   float32(propFloatOr(r, o, "rotate", 0)),
	}
	anim := ui.Snappy
	if a := parseAnimField(r, o, true); a != nil {
		anim = *a
	}
	attrs := []s.Attr{s.Pose(pose), ui.Animate(&ui.Transition{Pose: true, Opacity: true, Animation: anim})}
	if fade, ok := propFloat(r, o, engine.InternKey("fade")); ok && fade != 0 {
		attrs = append(attrs, s.Opacity(float32(max(0, min(1, 1-fade)))))
	}
	el.Style(attrs...)
}

type repeatOpts struct {
	run             uint64
	repeat          int
	alternate       bool
	delay, repDelay time.Duration
	nonMotion       bool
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

func (vm *workerVM) currentMotionTime() time.Duration {
	if f, ok := vm.currentFrame(); ok {
		return f.Time()
	}
	return 0
}

func (vm *workerVM) getMotionStart(fullKey string, run uint64, now time.Duration) time.Duration {
	if vm.motionStartTimes == nil {
		vm.motionStartTimes = make(map[string]motionStartEntry)
	}
	if ent, ok := vm.motionStartTimes[fullKey]; ok && ent.run == run && now >= ent.startTime {
		return ent.startTime
	}
	vm.motionStartTimes[fullKey] = motionStartEntry{startTime: now, run: run}
	return now
}

// runMotionCallback executes motion={(el) => stylePatch} with a strictly
// frame-scoped Element handle. Once the callback returns, the handle expires
// immediately so JS can never dereference a stale ui.Element across frames.
func runMotionCallback(vm *workerVM, el ui.Element, fn engine.Value) error {
	alive := true
	defer func() { alive = false }()
	slot := vm.motionSlot
	vm.motionSlot++
	now := vm.currentMotionTime()
	scopedKey := func(k string) string {
		return fmt.Sprintf("%d:%s", slot, k)
	}
	g := func(fn func(*engine.Realm, []engine.Value) (engine.Value, error)) any {
		return guardedFunc(&alive, motionExpiredErr, fn)
	}

	evalAnimateTo := func(keyStr string, target float32, anim ui.Animation) float32 {
		if vm.motionAnims == nil {
			vm.motionAnims = make(map[string]*motionValueState)
		}
		fk := scopedKey(keyStr)
		st, ok := vm.motionAnims[fk]
		if !ok || now < st.startTime {
			st = &motionValueState{from: target, to: target, startTime: now, anim: anim, init: true}
			vm.motionAnims[fk] = st
			return target
		}
		cur, _ := st.eval(now)
		if math.Abs(float64(target-st.to)) > 1e-6 {
			st.from = cur
			st.to = target
			st.startTime = now
			st.anim = anim
		}
		val, _ := st.eval(now)
		return val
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
			return moejs.Number(float64(evalAnimateTo(keyStr.GoString(), float32(target), anim))), nil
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
			return moejs.Number(float64(evalAnimateTo(keyStr.GoString(), float32(target), ui.Animation{Spring: sp}))), nil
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
			if vm.motionColorAnims == nil {
				vm.motionColorAnims = make(map[string]*motionColorState)
			}
			fk := scopedKey(keyStr.GoString())
			st, ok := vm.motionColorAnims[fk]
			if !ok || now < st.startTime {
				st = &motionColorState{from: targetCol, to: targetCol, startTime: now, anim: anim, init: true}
				vm.motionColorAnims[fk] = st
				return moejs.String(formatColor(targetCol)), nil
			}
			cur, _ := st.eval(now)
			if targetCol != st.to {
				st.from = cur
				st.to = targetCol
				st.startTime = now
				st.anim = anim
			}
			val, _ := st.eval(now)
			return moejs.String(formatColor(val)), nil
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

			var ro repeatOpts
			if oVal := moejs.Arg(args, 2); oVal.IsObject() {
				ro = parseRepeatOpts(r, oVal.AsObject())
			}
			start := vm.getMotionStart(scopedKey("kf:"+keyStr.GoString()), ro.run, now)
			total := kfs[len(kfs)-1].At
			pos, _ := evalRepeatClock(now-start, total, ro.repeat, ro.alternate, ro.delay, ro.repDelay)
			val := kfs[len(kfs)-1].Value
			if len(kfs) == 1 || pos <= 0 {
				val = kfs[0].Value
			} else {
				for i := 0; i < len(kfs)-1; i++ {
					if pos <= kfs[i+1].At {
						span := kfs[i+1].At - kfs[i].At
						u := float32(0)
						if span > 0 {
							u = float32(pos-kfs[i].At) / float32(span)
						}
						if kfs[i+1].Ease != nil {
							u = kfs[i+1].Ease(u)
						}
						val = kfs[i].Value + (kfs[i+1].Value-kfs[i].Value)*u
						break
					}
				}
			}
			return moejs.Number(float64(val)), nil
		}),

		"timeline": g(func(r *engine.Realm, args []engine.Value) (engine.Value, error) {
			keyStr, err := r.ToString(moejs.Arg(args, 0))
			if err != nil {
				return moejs.Undefined(), err
			}
			var ro repeatOpts
			paused, reverse := false, false
			var seek *time.Duration
			var progress *float32
			if oVal := moejs.Arg(args, 1); oVal.IsObject() {
				om := oVal.AsObject()
				ro = parseRepeatOpts(r, om)
				paused = propBoolOr(r, om, "paused", false)
				reverse = propBoolOr(r, om, "reverse", false)
				if seekMs, ok := propFloat(r, om, engine.InternKey("seekMs")); ok {
					d := time.Duration(seekMs * float64(time.Millisecond))
					seek = &d
				} else if prog, ok := propFloat(r, om, keyProgress); ok {
					p := float32(prog)
					progress = &p
				}
			}
			start := vm.getMotionStart(scopedKey("tl:"+keyStr.GoString()), ro.run, now)
			tl := &motionTimeline{
				now:       now,
				startTime: start,
				ro:        ro,
				paused:    paused,
				reverse:   reverse,
				seek:      seek,
				progress:  progress,
				labels:    make(map[string]time.Duration),
			}
			return makeTimelineJS(vm, tl, &alive)
		}),

		"settled": g(func(r *engine.Realm, args []engine.Value) (engine.Value, error) {
			k, err := r.ToString(moejs.Arg(args, 0))
			if err != nil {
				return moejs.Undefined(), err
			}
			fk := scopedKey(k.GoString())
			if st, ok := vm.motionAnims[fk]; ok {
				_, done := st.eval(now)
				return moejs.Bool(done), nil
			}
			if st, ok := vm.motionColorAnims[fk]; ok {
				_, done := st.eval(now)
				return moejs.Bool(done), nil
			}
			return moejs.Bool(true), nil
		}),

		"arrived": g(func(r *engine.Realm, args []engine.Value) (engine.Value, error) {
			k, err := r.ToString(moejs.Arg(args, 0))
			if err != nil {
				return moejs.Undefined(), err
			}
			fk := scopedKey(k.GoString())
			if st, ok := vm.motionAnims[fk]; ok {
				_, done := st.eval(now)
				return moejs.Bool(done), nil
			}
			if st, ok := vm.motionColorAnims[fk]; ok {
				_, done := st.eval(now)
				return moejs.Bool(done), nil
			}
			return moejs.Bool(false), nil
		}),

		"transitioning": g(func(_ *engine.Realm, _ []engine.Value) (engine.Value, error) {
			return moejs.Bool(el.Transitioning().Peek()), nil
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

type motionTimeline struct {
	now       time.Duration
	startTime time.Duration
	ro        repeatOpts
	paused    bool
	reverse   bool
	seek      *time.Duration
	progress  *float32
	prevStart time.Duration
	prevEnd   time.Duration
	totalDur  time.Duration
	labels    map[string]time.Duration
}

func (tl *motionTimeline) playhead() (time.Duration, bool) {
	if tl.seek != nil {
		pos := *tl.seek
		if pos < 0 {
			pos = 0
		}
		return pos, tl.totalDur > 0 && pos >= tl.totalDur
	}
	if tl.progress != nil {
		p := max(float32(0), min(float32(1), *tl.progress))
		pos := time.Duration(float64(tl.totalDur) * float64(p))
		return pos, p >= 1
	}
	if tl.paused {
		return 0, false
	}
	elapsed := tl.now - tl.startTime
	if elapsed < 0 {
		elapsed = 0
	}
	if tl.totalDur <= 0 {
		return elapsed, false
	}
	pos, done := evalRepeatClock(elapsed, tl.totalDur, tl.ro.repeat, tl.ro.alternate, tl.ro.delay, tl.ro.repDelay)
	if tl.reverse {
		pos = max(0, tl.totalDur-pos)
	}
	return pos, done
}

func (tl *motionTimeline) resolveStart(r *engine.Realm, v engine.Value) time.Duration {
	if !v.IsObject() {
		return tl.prevEnd
	}
	pm := v.AsObject()
	if ms, ok := propFloat(r, pm, engine.InternKey("afterPreviousMs")); ok {
		return max(0, tl.prevEnd+time.Duration(ms*float64(time.Millisecond)))
	}
	if ms, ok := propFloat(r, pm, engine.InternKey("withPreviousMs")); ok {
		return max(0, tl.prevStart+time.Duration(ms*float64(time.Millisecond)))
	}
	if lbl := propStrOr(r, pm, "atLabel", ""); lbl != "" {
		base := tl.labels[lbl]
		return max(0, base+time.Duration(propFloatOr(r, pm, "offsetMs", 0)*float64(time.Millisecond)))
	}
	if ms, ok := propFloat(r, pm, engine.InternKey("atMs")); ok {
		return max(0, time.Duration(ms*float64(time.Millisecond)))
	}
	return tl.prevEnd
}

func makeTimelineJS(vm *workerVM, tl *motionTimeline, alive *bool) (engine.Value, error) {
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
			from := float32(propFloatOr(r, tm, "from", 0))
			to := float32(propFloatOr(r, tm, "to", 0))
			dur := time.Duration(durMs * float64(time.Millisecond))
			start := tl.resolveStart(r, moejs.Arg(args, 1))
			end := start + dur
			tl.prevStart, tl.prevEnd = start, end
			if end > tl.totalDur {
				tl.totalDur = end
			}
			pos, _ := tl.playhead()
			if pos <= start {
				return moejs.Number(float64(from)), nil
			}
			if dur == 0 || pos >= end {
				return moejs.Number(float64(to)), nil
			}
			u := float32(pos-start) / float32(dur)
			if ease != nil {
				u = ease(u)
			}
			return moejs.Number(float64(from + (to-from)*u)), nil
		}),
		"label": guardedVoid(alive, motionExpiredErr, func(r *engine.Realm, args []engine.Value) error {
			name, err := r.ToString(moejs.Arg(args, 0))
			if err != nil {
				return err
			}
			tl.labels[name.GoString()] = tl.resolveStart(r, moejs.Arg(args, 1))
			return nil
		}),
		"progress": g(func(_ *engine.Realm, _ []engine.Value) (engine.Value, error) {
			if tl.totalDur <= 0 {
				return moejs.Number(0), nil
			}
			pos, _ := tl.playhead()
			return moejs.Number(max(0, min(1, float64(pos)/float64(tl.totalDur)))), nil
		}),
		"timeMs": g(func(_ *engine.Realm, _ []engine.Value) (engine.Value, error) {
			pos, _ := tl.playhead()
			return moejs.Number(float64(pos) / float64(time.Millisecond)), nil
		}),
		"durationMs": g(func(_ *engine.Realm, _ []engine.Value) (engine.Value, error) {
			return moejs.Number(float64(tl.totalDur) / float64(time.Millisecond)), nil
		}),
		"settled": g(func(_ *engine.Realm, _ []engine.Value) (engine.Value, error) {
			_, done := tl.playhead()
			return moejs.Bool(done), nil
		}),
		"arrived": g(func(_ *engine.Realm, _ []engine.Value) (engine.Value, error) {
			_, done := tl.playhead()
			return moejs.Bool(done), nil
		}),
	})
}
