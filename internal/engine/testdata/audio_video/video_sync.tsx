import { defineComposition } from "@anonmotion/core";
import { Box, Video } from "@anonmotion/ui";

export default defineComposition({
  id: "video-audio-sync-test",
  width: 64,
  height: 48,
  fps: 25,
  durationInFrames: 12,
  defaultProps: {
    videoPath: "",
    muteVideo: false,
  },
  setup(assets, props) {
    const clip = assets.video(props.videoPath);
    if (!clip.hasAudio || !clip.audio) {
      throw new Error("expected clip.hasAudio && clip.audio to be populated");
    }
    return { clip };
  },
  render(props, res) {
    return (
      <Box fill background="#000">
        <Video src={res.clip} fill muted={props.muteVideo} />
      </Box>
    );
  },
});
