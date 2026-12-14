// Local & remote font loader ("@anonmotion/fonts", mirrors "@remotion/fonts").
export const loadFont = (opts: any): string => opts.assets.font(opts.url, opts.family);
