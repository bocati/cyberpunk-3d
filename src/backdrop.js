// Raw WebGPU backdrop: a raymarched SDF skyline rendered on its own canvas behind
// the Three.js scene. No animation loop lives here — the main loop calls update().
import wgsl from './shaders/backdrop.wgsl?raw';

const TARGET_WIDTH = 480;
const MIN_HEIGHT = 120;
const MAX_HEIGHT = 360;
const UNIFORM_BYTES = 32; // vec2f res, f32 time, f32 yaw, f32 pitch (+pad to 16B)
const UNIFORM_FLOATS = UNIFORM_BYTES / 4;

const VERTEX_WGSL = `
@vertex
fn vs(@builtin(vertex_index) vi: u32) -> @builtin(position) vec4f {
  var pts = array<vec2f, 3>(
    vec2f(-1.0, -1.0),
    vec2f(3.0, -1.0),
    vec2f(-1.0, 3.0)
  );
  return vec4f(pts[vi], 0.0, 1.0);
}
`;

export function createBackdrop(canvas) {
  const hasGpu = !!canvas && typeof navigator !== 'undefined' && !!navigator.gpu;

  let device = null;
  let context = null;
  let pipeline = null;
  let uniformBuffer = null;
  let bindGroup = null;
  let format = 'bgra8unorm';
  let ready = false;
  let disposed = false;

  const uniforms = new Float32Array(UNIFORM_FLOATS);

  const api = {
    ok: hasGpu,
    update,
    resize,
    dispose,
  };

  if (!canvas) {
    api.ok = false;
    return api;
  }

  function internalSize() {
    let cw = canvas.clientWidth || 0;
    let ch = canvas.clientHeight || 0;
    if (cw <= 0 || ch <= 0) {
      const rect = canvas.getBoundingClientRect ? canvas.getBoundingClientRect() : null;
      cw = (rect && rect.width > 0 ? rect.width : 0) || 0;
      ch = (rect && rect.height > 0 ? rect.height : 0) || 0;
    }
    if (cw <= 0 || ch <= 0) {
      cw = (typeof window !== 'undefined' && window.innerWidth) || 16;
      ch = (typeof window !== 'undefined' && window.innerHeight) || 9;
    }
    const aspect = cw / Math.max(1e-4, ch);
    const w = TARGET_WIDTH;
    const h = Math.round(w / Math.max(1e-4, aspect));
    return { w, h: Math.max(MIN_HEIGHT, Math.min(MAX_HEIGHT, h)) };
  }

  function fallback() {
    api.ok = false;
    try {
      canvas.classList.add('no-gpu');
    } catch (e) {
      /* ignore */
    }
  }

  function fail(reason) {
    if (disposed) return;
    ready = false;
    fallback();
    try {
      // Drop any stale frame so the CSS gradient is visible.
      canvas.width = canvas.width;
    } catch (e) {
      /* ignore */
    }
    if (typeof console !== 'undefined' && console.warn) {
      console.warn('[backdrop] WebGPU backdrop disabled:', reason);
    }
  }

  function render() {
    if (!ready || disposed || !device || !context || !pipeline || !bindGroup) return;
    try {
      const encoder = device.createCommandEncoder();
      const pass = encoder.beginRenderPass({
        colorAttachments: [
          {
            view: context.getCurrentTexture().createView(),
            clearValue: { r: 0.0, g: 0.0, b: 0.0, a: 1.0 },
            loadOp: 'clear',
            storeOp: 'store',
          },
        ],
      });
      pass.setPipeline(pipeline);
      pass.setBindGroup(0, bindGroup);
      pass.draw(3);
      pass.end();
      device.queue.submit([encoder.finish()]);
    } catch (err) {
      fail(err && err.message ? err.message : err);
    }
  }

  function update(time, yaw, pitch) {
    if (!ready || disposed) return;
    uniforms[0] = canvas.width;
    uniforms[1] = canvas.height;
    uniforms[2] = Number.isFinite(time) ? time % 3600 : 0;
    uniforms[3] = Number.isFinite(yaw) ? yaw : 0;
    uniforms[4] = Number.isFinite(pitch) ? pitch : 0;
    device.queue.writeBuffer(uniformBuffer, 0, uniforms);
    render();
  }

  function resize() {
    if (disposed) return;
    const { w, h } = internalSize();
    if (canvas.width !== w) canvas.width = w;
    if (canvas.height !== h) canvas.height = h;
    uniforms[0] = w;
    uniforms[1] = h;
    if (ready) {
      device.queue.writeBuffer(uniformBuffer, 0, uniforms);
      render();
    }
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    ready = false;
    api.ok = false;
    try {
      if (context) context.unconfigure();
    } catch (e) {
      /* ignore */
    }
    try {
      if (device) device.destroy();
    } catch (e) {
      /* ignore */
    }
    context = null;
    pipeline = null;
    bindGroup = null;
    uniformBuffer = null;
    device = null;
  }

  async function init() {
    if (!hasGpu) {
      fallback();
      return;
    }
    try {
      const adapter = await navigator.gpu.requestAdapter({ powerPreference: 'low-power' });
      if (!adapter) {
        fail('no GPU adapter');
        return;
      }
      const dev = await adapter.requestDevice();
      if (disposed) {
        dev.destroy();
        return;
      }
      device = dev;
      dev.lost.then((info) => {
        fail(info && info.reason ? info.reason : 'device lost');
      });

      const ctx = canvas.getContext('webgpu');
      if (!ctx) {
        fail('unable to acquire a WebGPU canvas context');
        return;
      }
      context = ctx;
      format = navigator.gpu.getPreferredCanvasFormat();
      context.configure({ device, format, alphaMode: 'opaque' });

      device.pushErrorScope('validation');
      const module = device.createShaderModule({ code: VERTEX_WGSL + wgsl });
      const compilation = await module.getCompilationInfo();
      const scopeError = await device.popErrorScope();
      if (scopeError) {
        fail(scopeError.message || String(scopeError));
        return;
      }
      const compileError = compilation.messages.find((m) => m.type === 'error');
      if (compileError) {
        fail(`shader compile error: ${compileError.message}`);
        return;
      }

      device.pushErrorScope('validation');
      pipeline = device.createRenderPipeline({
        layout: 'auto',
        vertex: { module, entryPoint: 'vs' },
        fragment: { module, entryPoint: 'fs', targets: [{ format }] },
        primitive: { topology: 'triangle-list' },
      });
      const pipelineError = await device.popErrorScope();
      if (pipelineError) {
        fail(pipelineError.message || String(pipelineError));
        return;
      }

      uniformBuffer = device.createBuffer({
        size: UNIFORM_BYTES,
        usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
      });
      bindGroup = device.createBindGroup({
        layout: pipeline.getBindGroupLayout(0),
        entries: [{ binding: 0, resource: { buffer: uniformBuffer } }],
      });

      if (disposed) return;
      ready = true;
      api.ok = true;
      resize();
    } catch (err) {
      fail(err && err.message ? err.message : err);
    }
  }

  resize();
  init();

  return api;
}
