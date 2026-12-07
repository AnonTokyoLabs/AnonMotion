import { Composition, useFrame } from "@anonmotion/core";
import { Box } from "@anonmotion/ui";
import {
  getAudioData,
  getVideoMetadata,
  visualizeAudio,
  visualizeAudioWaveform,
  createSmoothSvgPath,
} from "@anonmotion/media-utils";

const Main = () => {
  useFrame();
  return <Box fill background="#111827" />;
};

export default () => (
  <Composition
    id="media-utils-test"
    component={Main}
    width={64}
    height={64}
    fps={30}
    durationInFrames={30}
    defaultProps={{
      videoPath: "",
    }}
    setup={(assets, props) => {
    const tone = assets.track(1.0, (tr) => {
      tr.note(0, { wave: "sine", freq: 440, duration: 1.0, gain: 0.85, env: "sustain" });
    });
    const audioData = getAudioData(tone);
    const vmeta = props.videoPath ? getVideoMetadata(props.videoPath) : null;

    const spec = visualizeAudio({
      audioData,
      frame: 15,
      fps: 30,
      numberOfSamples: 64,
      smoothing: false,
    });
    let maxBin = 0;
    let maxVal = -1;
    for (let i = 0; i < spec.length; i++) {
      if (spec[i] < 0 || spec[i] > 1) {
        throw new Error("spectrum out of [0,1]: " + spec[i]);
      }
      if (spec[i] > maxVal) {
        maxVal = spec[i];
        maxBin = i;
      }
    }

    const rms = visualizeAudioWaveform({
      audioData,
      frame: 15,
      fps: 30,
      numberOfSamples: 32,
      windowInSeconds: 0.05,
    });
    const avgRms = rms.reduce((a, b) => a + b, 0) / rms.length;

    const signed = visualizeAudioWaveform({
      audioData,
      frame: 15,
      fps: 30,
      numberOfSamples: 32,
      windowInSeconds: 0.01,
      signed: true,
    });
    let hasPos = false;
    let hasNeg = false;
    for (const v of signed) {
      if (v > 0.2) hasPos = true;
      if (v < -0.2) hasNeg = true;
    }

    const svg = createSmoothSvgPath({
      points: [
        { x: 0, y: 10 },
        { x: 10, y: 30 },
        { x: 20, y: 5 },
      ],
    });

    return {
      audioSampleRate: audioData.sampleRate,
      audioChannels: audioData.channelCount,
      audioDurationSec: Number(audioData.durationInSeconds.toFixed(3)),
      spectrumLen: spec.length,
      peakBin: maxBin,
      peakStrong: maxVal >= 0.5,
      highFreqQuiet: spec[40] < 0.15,
      rmsLen: rms.length,
      avgRmsRounded: Number(avgRms.toFixed(2)),
      signedZeroCrossing: hasPos && hasNeg,
      svgPath: svg,
      video: vmeta
        ? {
            width: vmeta.width,
            height: vmeta.height,
            hasAudio: vmeta.hasAudio,
            durationPositive: vmeta.durationInSeconds >= 0.3,
          }
        : null,
      };
    }}
  />
);
