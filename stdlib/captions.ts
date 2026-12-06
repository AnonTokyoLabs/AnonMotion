// Subtitle parsing, serialization, and word-level karaoke caption paging
// ("@anonmotion/captions", "anonmotion/captions", "anon:captions").

function parseTimestampMs(raw: string): number {
  const secs = raw.trim().replace(",", ".").split(":").reduce((acc, part) => acc * 60 + (parseFloat(part) || 0), 0);
  return Math.round(secs * 1000);
}

function formatTimestamp(ms: number, sep: "," | "."): string {
  const c = Math.max(0, Math.round(ms));
  const p2 = (n: number) => String(n).padStart(2, "0");
  return `${p2(Math.floor(c / 3600000))}:${p2(Math.floor((c % 3600000) / 60000))}:${p2(Math.floor((c % 60000) / 1000))}${sep}${String(c % 1000).padStart(3, "0")}`;
}

function parseCueFile(input: string, isVtt: boolean) {
  const raw = String(input || "").replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
  const captions: any[] = [];
  for (const block of raw.split(/\n\s*\n/)) {
    const lines = block.split("\n").map((l) => l.trim()).filter(Boolean);
    if (!lines.length || (!isVtt && lines.length < 2)) continue;
    if (isVtt && /^(WEBVTT|NOTE|STYLE)/.test(lines[0])) continue;
    const timeIdx = lines[0].includes("-->") ? 0 : lines.length >= 2 && lines[1].includes("-->") ? 1 : -1;
    if (timeIdx < 0) continue;
    const arrow = lines[timeIdx].indexOf("-->");
    const startMs = parseTimestampMs(lines[timeIdx].slice(0, arrow));
    const endMs = parseTimestampMs(lines[timeIdx].slice(arrow + 3).trim().split(/\s+/)[0]);
    const text = lines.slice(timeIdx + 1).join("\n").replace(/<\/?[^>]+>/g, "").trim();
    if (text) captions.push({ text, startMs, endMs, timestampMs: Math.round((startMs + endMs) * 0.5), confidence: null });
  }
  return { captions };
}

export const parseSrt = (opts: { input: string }) => parseCueFile(opts?.input, false);
export const parseVtt = (opts: { input: string }) => parseCueFile(opts?.input, true);

export function serializeSrt(opts: { lines?: any[]; captions?: any[] }): string {
  return (opts?.captions || opts?.lines || [])
    .map((c, i) => `${i + 1}\n${formatTimestamp(c.startMs, ",")} --> ${formatTimestamp(c.endMs, ",")}\n${c.text}\n`)
    .join("\n");
}

export function serializeVtt(opts: { captions: any[] }): string {
  const body = (opts?.captions || [])
    .map((c) => `${formatTimestamp(c.startMs, ".")} --> ${formatTimestamp(c.endMs, ".")}\n${c.text}\n`)
    .join("\n");
  return `WEBVTT\n\n${body}`;
}

export function createTikTokStyleCaptions(opts: { captions: any[]; combineTokensWithinMilliseconds: number }) {
  const windowMs = Math.max(100, opts?.combineTokensWithinMilliseconds || 1200);
  const allTokens: any[] = [];
  for (const cap of opts?.captions || []) {
    const trimmed = cap.text.trim();
    if (!trimmed) continue;
    const words = trimmed.split(/\s+/);
    if (words.length <= 1) {
      allTokens.push({ text: cap.text, fromMs: cap.startMs, toMs: cap.endMs });
      continue;
    }
    const span = Math.max(1, cap.endMs - cap.startMs);
    const totalChars = words.reduce((acc: number, w: string) => acc + w.length, 0) || words.length;
    let cursor = cap.startMs;
    for (let i = 0; i < words.length; i++) {
      const dur = i === words.length - 1 ? cap.endMs - cursor : Math.round((span * words[i].length) / totalChars);
      const next = Math.min(cap.endMs, cursor + Math.max(1, dur));
      allTokens.push({ text: i === 0 ? words[i] : " " + words[i], fromMs: cursor, toMs: next });
      cursor = next;
    }
  }

  const pages: any[] = [];
  let curTokens: any[] = [], pageStart = 0;
  const flush = () => {
    if (!curTokens.length) return;
    const startMs = curTokens[0].fromMs, endMs = curTokens[curTokens.length - 1].toMs;
    pages.push({ text: curTokens.map((t) => t.text).join("").trim(), startMs, durationMs: Math.max(1, endMs - startMs), tokens: curTokens });
    curTokens = [];
  };
  for (const tok of allTokens) {
    if (!curTokens.length) { pageStart = tok.fromMs; curTokens.push(tok); continue; }
    if (tok.toMs - pageStart > windowMs || tok.fromMs - curTokens[curTokens.length - 1].toMs > windowMs * 0.6) {
      flush();
      pageStart = tok.fromMs;
    }
    curTokens.push(tok);
  }
  flush();
  return { pages };
}

export const getActiveCaption = (captions: any[], timeMs: number) =>
  captions.find((c) => timeMs >= c.startMs && timeMs < c.endMs) ?? null;

export const getActivePage = (pages: any[], timeMs: number) =>
  pages.find((p) => timeMs >= p.startMs && timeMs < p.startMs + p.durationMs) ?? null;
