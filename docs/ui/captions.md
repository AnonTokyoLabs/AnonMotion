# Captions

`@anonmotion/captions` parses and serializes SRT and WebVTT subtitle files
and groups timed words into TikTok / karaoke-style pages synchronized to
`useFrame().timeMs`.

## Parsing and serializing SRT / WebVTT

```tsx
import {
  parseSrt,
  parseVtt,
  serializeSrt,
  serializeVtt,
  getActiveCaption,
} from "@anonmotion/captions";

const srtText = `1
00:00:00,000 --> 00:00:01,800
Pure Go, native GPU.

2
00:00:01,800 --> 00:00:03,600
Zero headless browser.
`;

const { captions } = parseSrt({ input: srtText });
// parseVtt({ input: vttText }) works identically for WebVTT files.
// serializeSrt({ captions }) and serializeVtt({ captions }) format them back.
```

Each `Caption` has:

| Field | Type | Description |
|---|---|---|
| `text` | `string` | Caption text (or word token). |
| `startMs` | `number` | Start timestamp in milliseconds. |
| `endMs` | `number` | End timestamp in milliseconds. |
| `timestampMs` | `number \| null \| undefined` | Optional word midpoint timestamp. |
| `confidence` | `number \| null \| undefined` | Optional ASR confidence score. |

### Rendering active subtitles

```tsx
function SubtitleOverlay({ captions }: { captions: Caption[] }) {
  const f = useFrame();
  const active = getActiveCaption(captions, f.timeMs);
  if (!active) return null;

  return (
    <Box absolute bottom={56} left={0} right={0} align="center">
      <Box padding={[10, 22]} radius={12} background="rgba(2, 6, 23, 0.78)">
        <Text fontSize={28} bold color="#f8fafc">
          {active.text}
        </Text>
      </Box>
    </Box>
  );
}
```

## Word-level TikTok and karaoke captions

When your captions carry per-word timestamps (such as Whisper or speech-to-text
output), group consecutive words into compact screen pages with
`createTikTokStyleCaptions` and highlight the currently spoken token with
`getActivePage`:

```tsx
import { useFrame } from "@anonmotion/core";
import { Row, Box, Text } from "@anonmotion/ui";
import {
  createTikTokStyleCaptions,
  getActivePage,
  type Caption,
} from "@anonmotion/captions";

function KaraokeCaptions({ wordCaptions }: { wordCaptions: Caption[] }) {
  const f = useFrame();
  const { pages } = createTikTokStyleCaptions({
    captions: wordCaptions,
    combineTokensWithinMilliseconds: 1200,
  });
  const page = getActivePage(pages, f.timeMs);
  if (!page) return null;

  return (
    <Box absolute bottom={72} left={0} right={0} align="center">
      <Row gap={10} padding={[12, 24]} radius={16} background="rgba(9, 9, 11, 0.8)">
        {page.tokens.map((tok, i) => {
          const spoken = f.timeMs >= tok.fromMs && f.timeMs < tok.toMs;
          return (
            <Text
              key={i}
              fontSize={36}
              bold
              color={spoken ? "#f472b6" : "#f8fafc"}
              scale={spoken ? 1.08 : 1.0}
            >
              {tok.text.trim()}
            </Text>
          );
        })}
      </Row>
    </Box>
  );
}
```

### `TikTokPage` and `TikTokToken`

- `TikTokPage`: `{ text: string; startMs: number; durationMs: number; tokens: TikTokToken[] }`
- `TikTokToken`: `{ text: string; fromMs: number; toMs: number }`

Precompute `parseSrt` / `createTikTokStyleCaptions` once at module level or
in `setup()` rather than re-parsing on every frame.
