import type { AssetsLoader, ImageHandle, SoundHandle } from "@anonmotion/core";

/** Batch-load a keyed dictionary of images from a shared base directory. */
export function loadImages<K extends string>(
  assets: AssetsLoader,
  baseDir: string,
  files: Record<K, string>
): Record<K, ImageHandle> {
  const out = {} as Record<K, ImageHandle>;
  for (const key of Object.keys(files) as K[]) {
    out[key] = assets.image(`${baseDir}/${files[key]}`);
  }
  return out;
}

/** Batch-load a keyed dictionary of sounds from a shared base directory. */
export function loadSounds<K extends string>(
  assets: AssetsLoader,
  baseDir: string,
  files: Record<K, string>
): Record<K, SoundHandle> {
  const out = {} as Record<K, SoundHandle>;
  for (const key of Object.keys(files) as K[]) {
    out[key] = assets.sound(`${baseDir}/${files[key]}`);
  }
  return out;
}
