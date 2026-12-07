import { Composition } from "@anonmotion/core";
import { Box } from "@anonmotion/ui";
import {
  parseSrt,
  parseVtt,
  serializeSrt,
  serializeVtt,
  createTikTokStyleCaptions,
  getActiveCaption,
  getActivePage,
} from "@anonmotion/captions";

const Main = () => <Box fill background="#000000" />;

export default () => (
  <Composition
    id="captions-test"
    component={Main}
    width={64}
    height={64}
    fps={30}
    durationInFrames={1}
    defaultProps={{
      srtInput: "",
    }}
    setup={(_assets, props) => {
      const parsed = parseSrt({ input: props.srtInput });
      const roundSrt = serializeSrt({ captions: parsed.captions });
      const reParsedSrt = parseSrt({ input: roundSrt });

      const vtt = serializeVtt({ captions: parsed.captions });
      const parsedVtt = parseVtt({ input: vtt });

      const { pages } = createTikTokStyleCaptions({
        captions: parsed.captions,
        combineTokensWithinMilliseconds: 1500,
      });

      return {
        srtOut: roundSrt,
        vttOut: vtt,
        summary: {
          parsedCount: parsed.captions.length,
          reParsedCount: reParsedSrt.captions.length,
          vttCount: parsedVtt.captions.length,
          activeAt600: getActiveCaption(parsed.captions, 600)?.text ?? null,
          activeAt1800: getActiveCaption(parsed.captions, 1800)?.text ?? null,
          activePageAt3000: getActivePage(pages, 3000)?.text ?? null,
          pages,
        },
      };
    }}
  />
);
