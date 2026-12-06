// Font loading helpers ("@anonmotion/fonts", "anonmotion/fonts", "anon:fonts").
export const loadFont = (opts: any): string => opts.assets.font(opts.url, opts.family);
export const loadGoogleFont = (opts: any): string =>
  opts.assets.googleFont(opts.family, { weight: opts.weight ?? 400, italic: !!opts.italic });
