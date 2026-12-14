// Cached Google Fonts loader ("@anonmotion/google-fonts", mirrors "@remotion/google-fonts").
export const loadGoogleFont = (opts: any): string =>
  opts.assets.googleFont(opts.family, { weight: opts.weight ?? 400, italic: !!opts.italic });
