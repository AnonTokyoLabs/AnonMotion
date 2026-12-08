declare module "@anonmotion/core" {
  import type { EffectDescriptor, ShaderDescriptor, Vec2, Vec4 } from "@anonmotion/shader";
  import type { BaseElementProps } from "@anonmotion/ui";

  type FC<P = BaseElementProps> = (props: P) => any;

  export interface FrameInfo { index: number; exact: number; count: number; fps: number; seconds: number; progress: number; timeMs: number; }
  export interface ViewportRect {
    readonly width: number;
    readonly height: number;
    readonly x: number;
    readonly y: number;
    readonly left: number;
    readonly top: number;
    readonly right: number;
    readonly bottom: number;
    readonly cx: number;
    readonly cy: number;
    readonly vw: number;
    readonly vh: number;
    readonly vmin: number;
    readonly vmax: number;
    readonly aspectRatio: number;
  }
  export interface VideoConfig { id: string; width: number; height: number; fps: number; durationInFrames: number; scale: number; readonly viewport: ViewportRect; }
  export interface SoundHandle { readonly __amAsset: "sound"; readonly id: number; readonly sampleRate: number; readonly channelCount: number; readonly durationInSeconds: number; }
  export interface ImageHandle {
    readonly __amAsset: "image"; readonly id: number; readonly width: number; readonly height: number;
    sample(pos: Vec2): Vec4;
    at(pos: Vec2): Vec4;
    readonly size: Vec2;
  }
  export interface VideoHandle {
    readonly __amAsset: "video"; readonly id: number; readonly width: number; readonly height: number;
    readonly fps: number; readonly duration: number; readonly durationInSeconds: number; readonly hasAudio: boolean; readonly audio?: SoundHandle;
  }
  export interface GifHandle {
    readonly __amAsset: "gif"; readonly id: number; readonly width: number; readonly height: number;
    readonly frameCount: number; readonly durationInSeconds: number; readonly loopCount: number;
  }
  export interface VideoLoadOptions {
    fps?: number; width?: number; height?: number; maxWidth?: number; maxHeight?: number;
    crop?: [number, number, number, number]; muted?: boolean; noAudio?: boolean;
  }
  export interface ShaderHandle { readonly __amAsset: "shader"; readonly id: number; }

  export interface TrackBuilder {
    note(timeSec: number, opts: { wave?: "sine" | "triangle" | "square" | "pulse" | "saw" | "noise"; freq?: number; freqEnd?: number; duration?: number; gain?: number; attack?: number; pan?: number; duty?: number; env?: "decay" | "sustain" }): void;
    mute(timeSec: number, durationSec: number): void;
    chord(timeSec: number, freqs: number[], opts?: { wave?: "sine" | "triangle" | "square" | "saw"; duration?: number; gain?: number; attack?: number }): void;
    kick(timeSec: number, gain?: number): void;
    snare(timeSec: number, gain?: number, gated?: boolean): void;
    hat(timeSec: number, gain?: number, open?: boolean): void;
    whoosh(timeSec: number, duration?: number, gain?: number): void;
    pop(timeSec: number, freq?: number, gain?: number): void;
    boing(timeSec: number, freq?: number, gain?: number): void;
    click(timeSec: number, freq?: number, gain?: number): void;
    sparkle(timeSec: number, gain?: number): void;
    sample(timeSec: number, sound: SoundHandle, opts?: { gain?: number; rate?: number; startSec?: number; durationSec?: number; pan?: number }): void;
  }

  export interface AssetsLoader {
    sound(path: string): SoundHandle;
    pluck(opts?: number | { freq?: number; duration?: number; gain?: number }): SoundHandle;
    image(path: string): ImageHandle;
    gif(path: string): GifHandle;
    video(path: string, opts?: VideoLoadOptions): VideoHandle;
    track(durationSec: number, build: (t: TrackBuilder) => void): SoundHandle;
    duck(target: SoundHandle | string, sidechain: SoundHandle | string, opts?: AudioDuckConfig): SoundHandle;
    shader(kageSource: string | ShaderDescriptor | EffectDescriptor): ShaderHandle;
    shaderFile(path: string): ShaderHandle;
    font(path: string, family?: string): string;
    googleFont(family: string, opts?: { weight?: number; italic?: boolean } | number): string;
  }

  export interface MetadataResult<P extends Record<string, any> = Record<string, any>> {
    durationInFrames?: number; frames?: number; width?: number; height?: number; fps?: number;
    scale?: number; dark?: boolean; background?: string; transparent?: boolean; locale?: string; props?: Partial<P>;
  }
  export interface CompositionProps<P extends Record<string, any> = Record<string, any>, A extends Record<string, any> = Record<string, any>>
    extends Omit<MetadataResult<P>, "frames" | "props"> {
    id: string;
    component?: (props: P, assets: A) => any;
    lazyComponent?: () => Promise<{ default: (props: P, assets: A) => any } | ((props: P, assets: A) => any)> | ((props: P, assets: A) => any);
    motionBlur?: { samples: number; shutter?: number };
    defaultProps?: P;
    calculateMetadata?: (opts: { props: P; defaultProps: P; assets: AssetsLoader }) => MetadataResult<P> | void;
    setup?: (assets: AssetsLoader, props: P) => A;
  }
  export interface StillProps<P extends Record<string, any> = Record<string, any>, A extends Record<string, any> = Record<string, any>>
    extends Omit<CompositionProps<P, A>, "durationInFrames" | "fps"> {
    durationInFrames?: number;
    fps?: number;
  }

  export interface Context<T> {
    (props: { value: T; children?: any }): any;
    readonly id: number;
    readonly defaultValue: T;
    Provider(props: { value: T; children?: any }): any;
  }

  export interface StaticFileEntry {
    readonly name: string;
    readonly src: string;
    readonly size: number;
    readonly isFile: boolean;
    readonly isDirectory: boolean;
  }

  export interface PrefetchOptions {
    kind?: "auto" | "image" | "audio" | "video" | "gif";
    muted?: boolean;
  }
  export interface PrefetchHandle {
    readonly src: string;
    readonly kind: "image" | "audio" | "video" | "gif";
    readonly ready: boolean;
    readonly error?: string;
    waitUntilDone(): Promise<void>;
    free(): void;
  }

  export interface AudioCarveOptions {
    /** Center frequency of the dynamic vocal-presence EQ notch in Hz (default 2200). */
    freqHz?: number;
    /** Q factor controlling notch bandwidth (default 0.85). */
    q?: number;
    /** Mid-band attenuation in dB at full ducking depth, in [-24, 0] (default -6). */
    gainDb?: number;
  }

  export interface AudioDuckConfig {
    /** Target linear gain multiplier while ducked, in [0, 1] (default 0.25, ~-12 dB). */
    gain?: number;
    /** Alternative to `gain`: target attenuation in dB (e.g. -12). Overrides `gain` when set. */
    gainDb?: number;
    /** Sidechain RMS detector threshold in dBFS (default -32). */
    thresholdDb?: number;
    /** Soft-knee width in dB around `thresholdDb` (default 6). */
    kneeDb?: number;
    /** Exponential fade-down time constant in milliseconds (default 60). */
    attackMs?: number;
    /** Hold duration in milliseconds before releasing across brief speech pauses (default 180). */
    holdMs?: number;
    /** Exponential recovery time constant in milliseconds (default 320). */
    releaseMs?: number;
    /** Lookahead window in milliseconds so ducking begins just before speech starts (default 25). */
    lookaheadMs?: number;
    /** Dynamic vocal-presence EQ carving: `true` for defaults or custom `AudioCarveOptions`. */
    carve?: boolean | AudioCarveOptions;
  }

  export interface AudioDuckOptions extends AudioDuckConfig {
    /** Sidechain bus name (or list of bus names) that triggers ducking (e.g. "voice"). */
    by: string | readonly string[];
  }

  export interface AudioPlayOptions {
    volume?: number | ((frame: number) => number); muted?: boolean;
    trimBefore?: number; trimAfter?: number; startFrom?: number; endAt?: number;
    startMs?: number; startSeconds?: number; endSeconds?: number; playbackRate?: number; loop?: boolean;
    /** Named audio bus this cue contributes to for sidechain routing (e.g. "voice", "sfx"). */
    bus?: string;
    /** Sidechain auto-ducking triggered by one or more named buses (`"voice"`, `["voice", "sfx"]`, or options). */
    duck?: string | readonly string[] | AudioDuckOptions;
  }

  export function Composition<P extends Record<string, any> = Record<string, any>, A extends Record<string, any> = Record<string, any>>(props: CompositionProps<P, A>): any;
  export function Still<P extends Record<string, any> = Record<string, any>, A extends Record<string, any> = Record<string, any>>(props: StillProps<P, A>): any;
  export function Folder(props: { name: string; children?: any }): any;
  export function createContext<T>(defaultValue: T): Context<T>;
  export function useContext<T>(ctx: Context<T>): T;

  export function useFrame(): FrameInfo;
  export function useCurrentFrame(): number;
  export function useVideoConfig(): VideoConfig;
  export function useCurrentScale(): number;
  export function useAssets<A extends Record<string, any> = Record<string, any>>(): A;
  export function getInputProps<P extends Record<string, any> = Record<string, any>>(): P;
  export function getStaticFiles(subDir?: string): StaticFileEntry[];
  export function cancelRender(reason: unknown): never;
  export function prefetch(src: string, options?: PrefetchOptions): PrefetchHandle;
  export function audio(sound: SoundHandle | string | null | undefined, options?: AudioPlayOptions): void;
  export function Audio(props: AudioPlayOptions & { src: SoundHandle | string | null | undefined }): any;
  export function random(seed?: string | number): number;
  export function randomFloat(seed: string | number, min: number, max: number): number;
  export function randomInt(seed: string | number, min: number, max: number): number;
  export function randomPick<T>(seed: string | number, items: readonly T[]): T;
  export function staticFile(relPath: string): string;

  export const Fragment: any;
  export function Sequence(props: { from?: number; duration?: number; durationInFrames?: number; layout?: "absolute-fill" | "none"; premountFor?: number; postmountFor?: number; name?: string; children?: any }): any;
  export const Series: ((props: { children?: any }) => any) & { Sequence: (props: { duration?: number; durationInFrames?: number; offset?: number; layout?: "absolute-fill" | "none"; premountFor?: number; postmountFor?: number; name?: string; children?: any }) => any };
  export function Loop(props: { duration?: number; durationInFrames?: number; times?: number; layout?: "absolute-fill" | "none"; children?: any }): any;
  export const Layer: FC, AbsoluteFill: typeof Layer;
  export function Freeze(props: { frame: number; active?: boolean; children?: any }): any;
  export function Camera(props: BaseElementProps & { x?: number; y?: number; zoom?: number; rotation?: number; originX?: number; originY?: number }): any;
}

declare module "anonmotion/core" { export * from "@anonmotion/core"; }
declare module "anon:core" { export * from "@anonmotion/core"; }
