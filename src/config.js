export const CONFIG = {
  // Internal render resolution: the 3D scene is rasterised at a fraction of the CSS
  // viewport and upscaled with nearest sampling. The upscale is the pixel-art style;
  // 0.75 keeps sign lettering legible (1080 internal lines on a 1440p display).
  render: {
    scale: 0.75,          // 1440p CSS viewport -> 1080 internal lines
    minHeight: 540,
    maxHeight: 1200,
    maxWidth: 2400,
  },

  camera: {
    position: [0, 1.9, 26],
    fov: 62,
    near: 0.1,
    far: 320,
    startYaw: 0.08,
    startPitch: -0.02,
  },

  look: {
    // radians per CSS pixel of middle-mouse drag
    sensitivity: 0.0032,
    pitchClamp: 1.53, // ~88 degrees; the view can reach the zenith and the pavement
    damping: 11.0,    // higher = snappier
    idleAmplitude: 0.005,
    idleSpeed: 0.16,
  },

  post: {
    // Tuned for the ~1080-line internal target. Film effects are applied at that
    // texel scale, so defaults are kept low enough to leave sign text readable.
    bloom: 0.9,
    bloomRadius: 7.6,     // target pixels at 1080 internal height; scaled in post.js
    bloomThreshold: 0.46,
    grain: 0.024,
    scanline: 0.018,
    aberration: 0.00055,
    vignette: 0.38,
    exposure: 1.5,
    sharpen: 0.08,        // 5-tap unsharp on the nearest-upscaled sample (0..0.15)
  },

  fx: {
    rainCount: 950,
    fogColor: 0x070b16,
    skylineGlow: 0x1b2a4a,
  },
};
