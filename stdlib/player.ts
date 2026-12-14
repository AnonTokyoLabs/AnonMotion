// Pure-JS <Player> component for embedding nested composition previews
// ("@anonmotion/player").
import { Box, Column, Row, Sequence, Text, useFrame } from "./core";
import { jsx } from "./jsx-runtime";

export function Player(props: any) {
  const p = props || {};
  const total = Math.max(1, Math.round(p.durationInFrames || 90)), fps = p.fps > 0 ? p.fps : 30;
  const inF = p.inFrame != null ? Math.max(0, Math.min(total - 1, Math.round(p.inFrame))) : 0;
  const outF = p.outFrame != null ? Math.max(inF, Math.min(total - 1, Math.round(p.outFrame))) : total - 1;
  const span = Math.max(1, outF - inF + 1);
  const initF = p.initialFrame != null ? Math.round(p.initialFrame) : inF;
  const rate = typeof p.playbackRate === "number" && p.playbackRate !== 0 ? p.playbackRate : 1;
  const controls = !!p.controls, outer = useFrame();
  const elapsed = Math.floor(outer.exact * (fps / (outer.fps > 0 ? outer.fps : 30)) * rate);
  const rawTarget = initF + elapsed;
  const target = p.loop ? inF + ((((rawTarget - inF) % span) + span) % span) : Math.max(inF, Math.min(outF, rawTarget));

  const stageW = p.width || p.compositionWidth || 640, stageH = p.height || p.compositionHeight || 360;
  const barH = controls ? 40 : 0, viewH = Math.max(1, stageH - barH);
  const compW = p.compositionWidth || stageW, compH = p.compositionHeight || viewH;
  const bg = p.background || "#020617";

  const stageChild = p.component
    ? jsx(Sequence, { from: outer.index - target, duration: total, children: jsx(p.component, p.inputProps || {}) })
    : null;

  const children: any[] = [
    jsx(Box, {
      width: stageW, height: viewH, clip: true, align: "center", justify: "center", background: bg,
      children: jsx(Box, { width: compW, height: compH, scale: Math.min(stageW / compW, viewH / compH), clip: true, children: stageChild }),
    }),
  ];

  if (controls) {
    const pct = span > 1 ? Math.max(0, Math.min(1, (target - inF) / (span - 1))) : 1;
    children.push(jsx(Row, {
      width: stageW, height: barH, padding: [0, 12], gap: 10, alignItems: "center", background: "#0f172a",
      children: [
        jsx(Box, {
          padding: [2, 8], radius: 999, background: "rgba(244,244,245,0.12)", flexShrink: 0,
          children: jsx(Text, { fontSize: 11, fontWeight: 600, color: "#e2e8f0", children: rate < 0 ? "REV" : "PLAY" }),
        }),
        jsx(Box, {
          grow: 1, height: 6, radius: 3, background: "#334155", clip: true,
          children: jsx(Box, { width: `${(pct * 100).toFixed(2)}%`, height: 6, radius: 3, background: "#3b82f6" }),
        }),
        jsx(Text, { fontSize: 12, color: "#cbd5e1", children: target + " / " + total }),
      ],
    }));
  }

  return jsx(Column, {
    width: stageW, height: stageH, radius: p.radius !== undefined ? p.radius : 10, clip: true,
    border: p.border || { width: 1, color: "rgba(148,163,184,0.28)" }, background: bg,
    opacity: p.opacity, translate: p.translate, translateX: p.translateX, translateY: p.translateY,
    scale: p.scale, rotate: p.rotate, children,
  });
}
