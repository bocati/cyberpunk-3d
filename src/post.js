import * as THREE from 'three';
import { CONFIG } from './config.js';

// Low-res scene -> filmic CRT-ish fullscreen pass: a light 5-tap unsharp, chromatic
// aberration, cheap wide bloom, neon grade, animated grain, scanlines, dithering.
// The render target keeps NearestFilter, so the fullscreen pass is the pixel-art upscale.
export function createPost(renderer) {
  const P = CONFIG.post;

  // Half-float keeps bloom/grain out of the 8-bit quantisation floor; fall back to
  // unsigned byte on any target where float colour buffers are not renderable.
  const halfFloat = renderer.extensions.has('EXT_color_buffer_float')
    || renderer.extensions.has('EXT_color_buffer_half_float');

  const target = new THREE.WebGLRenderTarget(2, 2, {
    minFilter: THREE.NearestFilter,
    magFilter: THREE.NearestFilter,
    depthBuffer: true,
    stencilBuffer: false,
    samples: 0,
    type: halfFloat ? THREE.HalfFloatType : THREE.UnsignedByteType,
  });
  target.texture.colorSpace = THREE.SRGBColorSpace;
  target.texture.generateMipmaps = false;

  const uniforms = {
    tDiffuse: { value: target.texture },
    resolution: { value: new THREE.Vector2(2, 2) },
    time: { value: 0 },
    bloom: { value: P.bloom },
    bloomRadius: { value: P.bloomRadius },
    bloomThreshold: { value: P.bloomThreshold },
    grain: { value: P.grain },
    scanline: { value: P.scanline },
    aberration: { value: P.aberration },
    vignette: { value: P.vignette },
    bloomScale: { value: 1 },
    sharpen: { value: P.sharpen },
  };

  const material = new THREE.ShaderMaterial({
    uniforms,
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
    vertexShader: /* glsl */`
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = vec4(position.xy, 0.0, 1.0);
      }
    `,
    fragmentShader: /* glsl */`
      precision highp float;
      varying vec2 vUv;
      uniform sampler2D tDiffuse;
      uniform vec2 resolution;
      uniform float time;
      uniform float bloom;
      uniform float bloomRadius;
      uniform float bloomThreshold;
      uniform float grain;
      uniform float scanline;
      uniform float aberration;
      uniform float vignette;
      uniform float bloomScale;
      uniform float sharpen;

      float hash12(vec2 p) {
        vec3 p3 = fract(vec3(p.xyx) * 0.1031);
        p3 += dot(p3, p3.yzx + 33.33);
        return fract((p3.x + p3.y) * p3.z);
      }

      float luma(vec3 c) { return dot(c, vec3(0.299, 0.587, 0.114)); }

      vec3 tap(vec2 uv) {
        vec4 c = texture2D(tDiffuse, uv);
        float l = luma(c.rgb);
        float k = smoothstep(bloomThreshold, bloomThreshold + 0.35, l);
        return c.rgb * k;
      }

      void main() {
        vec2 res = resolution;
        vec2 uv = vUv;
        vec2 center = uv - 0.5;
        float r2 = dot(center, center);

        // 5-tap unsharp of the nearest-upscaled sample, one source texel apart. Very
        // light so neon edges gain contrast without ringing around thin sign strokes.
        vec2 texel = 1.0 / res;
        vec4 base = texture2D(tDiffuse, uv);
        vec3 around =
          texture2D(tDiffuse, uv + vec2(texel.x, 0.0)).rgb +
          texture2D(tDiffuse, uv - vec2(texel.x, 0.0)).rgb +
          texture2D(tDiffuse, uv + vec2(0.0, texel.y)).rgb +
          texture2D(tDiffuse, uv - vec2(0.0, texel.y)).rgb;
        vec3 baseRgb = base.rgb + (base.rgb - around * 0.25) * sharpen;

        // Chromatic aberration, stronger toward the edges.
        float ab = aberration * (0.35 + r2 * 2.2);
        vec2 dir = center * ab;
        vec3 col;
        col.r = texture2D(tDiffuse, uv + dir).r;
        col.g = baseRgb.g;
        col.b = texture2D(tDiffuse, uv - dir).b;

        // Wide, cheap neon bloom; radius is defined at 1080 internal lines and scaled
        // by the target height so the halo keeps its screen size at any internal res.
        vec2 px = (bloomRadius * bloomScale) / res;
        vec3 glow = vec3(0.0);
        glow += tap(uv + vec2( px.x, 0.0)) * 1.0;
        glow += tap(uv + vec2(-px.x, 0.0)) * 1.0;
        glow += tap(uv + vec2(0.0,  px.y)) * 1.0;
        glow += tap(uv + vec2(0.0, -px.y)) * 1.0;
        glow += tap(uv + vec2( px.x,  px.y) * 0.7) * 0.8;
        glow += tap(uv + vec2(-px.x,  px.y) * 0.7) * 0.8;
        glow += tap(uv + vec2( px.x, -px.y) * 0.7) * 0.8;
        glow += tap(uv + vec2(-px.x, -px.y) * 0.7) * 0.8;
        glow += tap(uv + vec2( px.x * 2.1, 0.0)) * 0.55;
        glow += tap(uv + vec2(-px.x * 2.1, 0.0)) * 0.55;
        glow += tap(uv + vec2(0.0,  px.y * 2.1)) * 0.55;
        glow += tap(uv + vec2(0.0, -px.y * 2.1)) * 0.55;
        glow *= 0.115;
        float glowA = clamp(luma(glow) * 2.0, 0.0, 1.0);

        col += glow * bloom;

        // Neon grade: cool shadows, hot magenta/cyan highlights, gentle S-curve.
        float l = luma(col);
        col = mix(vec3(l), col, 1.12);
        col += vec3(-0.012, 0.003, 0.02) * (1.0 - clamp(l, 0.0, 1.0));
        col += vec3(0.016, -0.004, 0.012) * smoothstep(0.45, 1.0, l);
        col = mix(col, col * col * (3.0 - 2.0 * col), 0.22);

        // Scanlines / aperture grille in output-pixel space; pinning them to the low-res
        // grid would alias into moire under the non-integer nearest upscale.
        col *= 1.0 - scanline * (0.5 + 0.5 * sin(gl_FragCoord.y * 3.14159265));
        col *= 1.0 - scanline * 0.25 * step(0.5, fract(gl_FragCoord.x * 0.5));

        // Vignette (scene layer only; CSS also darkens the backdrop).
        float vig = smoothstep(0.95, 0.32, length(center * vec2(1.0, 1.08)));
        col *= mix(1.0 - vignette, 1.0, vig);

        // Animated film grain at output-pixel scale, so it reads as film rather than
        // as texture in the nearest upscale.
        vec2 gseed = gl_FragCoord.xy + fract(time) * 91.7;
        float n = hash12(gseed) - 0.5;
        float n2 = hash12(gseed.yx * 1.37 + 7.1) - 0.5;
        col += vec3(n, n2, n * 0.6) * grain * (0.65 + 0.35 * (1.0 - luma(col)));

        // Dither to kill banding through the upscale.
        col += (hash12(gl_FragCoord.xy + time * 13.0) - 0.5) / 255.0;

        float alpha = clamp(base.a + glowA * bloom * 0.75, 0.0, 1.0);
        gl_FragColor = vec4(max(col, 0.0), alpha);
      }
    `,
  });

  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material);
  quad.frustumCulled = false;
  const quadScene = new THREE.Scene();
  quadScene.add(quad);
  const quadCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

  function setSize(w, h) {
    // Sizes arrive already rounded to integers; nearest sampling then handles the
    // non-integer CSS ratio (e.g. 1440 / 1080) without any filtering step.
    const width = Math.max(2, Math.round(w));
    const height = Math.max(2, Math.round(h));
    target.setSize(width, height);
    uniforms.resolution.value.set(width, height);
    uniforms.bloomScale.value = height / 1080;
    renderer.setPixelRatio(1);
    renderer.setSize(window.innerWidth, window.innerHeight, false);
  }

  function render(scene, camera, time) {
    renderer.setRenderTarget(target);
    renderer.clear();
    renderer.render(scene, camera);
    renderer.setRenderTarget(null);
    uniforms.time.value = time;
    renderer.render(quadScene, quadCamera);
  }

  function dispose() {
    target.dispose();
    material.dispose();
    quad.geometry.dispose();
  }

  return { target, uniforms, setSize, render, dispose, getSize: () => [target.width, target.height] };
}
