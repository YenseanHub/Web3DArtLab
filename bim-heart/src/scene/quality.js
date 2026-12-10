// 帧率自适应: 只接管 renderer 像素比与 composer pass 状态, 不重建管线。

const LEVELS = ['low', 'medium', 'high'];
const PRESETS = {
  high: { shadow: 2048, dof: true, bloom: 1 },
  medium: { shadow: 1024, dof: false, bloom: 1 },
  low: { shadow: 512, dof: false, bloom: 0.6 },
};

const WINDOW = 120;
const EVAL_MS = 1500;
const DOWN_MS = 22;
const UP_MS = 13;
const DOWN_HITS = 2;
const UP_HITS = 4;
const MAX_FRAME_MS = 250;

function getDpr() {
  const d = typeof window !== 'undefined' ? window.devicePixelRatio : 1;
  return Number.isFinite(d) && d > 0 ? d : 1;
}

function ratioFor(name) {
  const d = getDpr();
  if (name === 'high') return Math.min(d, 2);
  if (name === 'medium') return Math.min(d, 1.25);
  return 0.75;
}

// pass 按结构特征识别, 不依赖具体变量名; 识别不到就跳过。
function isBokehLike(p) {
  if (!p) return false;
  if (p.isBokehPass || p.materialBokeh) return true;
  const u = p.uniforms;
  if (u && 'focus' in u && ('aperture' in u || 'maxblur' in u)) return true;
  return !!p.constructor && p.constructor.name === 'BokehPass';
}

function isBloomLike(p) {
  if (!p) return false;
  if (p.isUnrealBloomPass) return true;
  if (typeof p.strength === 'number' && typeof p.radius === 'number' && typeof p.threshold === 'number') return true;
  return !!p.constructor && p.constructor.name === 'UnrealBloomPass';
}

function collect(composer) {
  const bokeh = [];
  const bloom = [];
  const shadows = [];
  const seenScenes = new Set();
  const passes = Array.isArray(composer?.passes) ? composer.passes : [];
  for (const p of passes) {
    if (isBokehLike(p)) bokeh.push(p);
    if (isBloomLike(p)) bloom.push(p);
    const scene = p?.scene;
    if (scene && typeof scene.traverse === 'function' && !seenScenes.has(scene)) {
      seenScenes.add(scene);
      try {
        scene.traverse((o) => {
          const s = o?.isDirectionalLight && o.castShadow ? o.shadow : null;
          if (s?.mapSize?.set && !shadows.includes(s)) shadows.push(s);
        });
      } catch (_) { /* 场景不可遍历时跳过 */ }
    }
  }
  return { bokeh, bloom, shadows };
}

function setShadowSizeFor(s, size) {
  if (!s?.mapSize?.set || !Number.isFinite(size)) return;
  if (s.mapSize.x === size && s.mapSize.y === size) return;
  try {
    s.mapSize.set(size, size);
    if (s.map) { s.map.dispose(); s.map = null; }
    s.needsUpdate = true;
  } catch (_) { /* 阴影资源不可重建时只跳过尺寸调整 */ }
}

function toFrameMs(dt) {
  if (!Number.isFinite(dt) || dt <= 0) return 0;
  return dt >= 1 ? dt : dt * 1000; // THREE.Clock 的 dt 是秒; >=1 时兼容毫秒输入。
}

export function createQuality({ renderer, composer } = {}) {
  const { bokeh, bloom, shadows } = collect(composer);
  // 逐 pass 自动重置会让统计只剩最后一个全屏 quad, 由本模块接管整帧累积
  const info = renderer?.info;
  const baseAutoReset = info ? info.autoReset : undefined;
  if (info) info.autoReset = false;
  const baseStrengths = bloom.map((p) => (typeof p.strength === 'number' ? p.strength : null));
  const baseDof = bokeh.map((p) => p.enabled !== false);
  const baseShadowSizes = shadows.map((s) => s.mapSize.x);
  const baseRatio = typeof renderer?.getPixelRatio === 'function' ? renderer.getPixelRatio() : ratioFor('high');

  const samples = new Float64Array(WINDOW);
  let sampleCount = 0;
  let cursor = 0;
  let evalAccum = 0;
  let evalSamples = 0;
  let downHits = 0;
  let upHits = 0;
  let disposed = false;
  let level = 'high';

  const stats = { fps: 0, p95: 0, drawCalls: 0, triangles: 0 };
  const probe = { level: 'high', fps: 0, p95: 0, drawCalls: 0, triangles: 0 };
  if (typeof window !== 'undefined') window.__quality = probe;

  function syncProbe() {
    probe.level = level;
    probe.fps = stats.fps;
    probe.p95 = stats.p95;
    probe.drawCalls = stats.drawCalls;
    probe.triangles = stats.triangles;
  }

  function readInfo() {
    const r = renderer?.info?.render;
    stats.drawCalls = r && Number.isFinite(r.calls) ? r.calls : 0;
    stats.triangles = r && Number.isFinite(r.triangles) ? r.triangles : 0;
  }

  function measure() {
    const n = sampleCount;
    if (n === 0) { stats.fps = 0; stats.p95 = 0; return; }
    const arr = Array.prototype.slice.call(samples, 0, n);
    let total = 0;
    for (let i = 0; i < n; i++) total += arr[i];
    const mean = total / n;
    stats.fps = mean > 0 ? Math.round(10000 / mean) / 10 : 0;
    arr.sort((a, b) => a - b);
    stats.p95 = Math.round(arr[Math.ceil(n * 0.95) - 1] * 100) / 100;
  }

  function resizeAll(ratio) {
    const w = typeof window !== 'undefined' ? window.innerWidth : 0;
    const h = typeof window !== 'undefined' ? window.innerHeight : 0;
    if (!w || !h) return;
    renderer?.setPixelRatio?.(ratio);
    renderer?.setSize?.(w, h);
    composer?.setPixelRatio?.(ratio);
    composer?.setSize?.(w, h);
  }

  function applyLevel(name, doResize) {
    const preset = PRESETS[name] || PRESETS.high;
    try {
      if (doResize) resizeAll(ratioFor(name));
      bokeh.forEach((p) => { p.enabled = preset.dof; });
      bloom.forEach((p, i) => {
        const base = baseStrengths[i];
        if (typeof base === 'number') p.strength = base * preset.bloom;
      });
      shadows.forEach((s) => setShadowSizeFor(s, preset.shadow));
    } catch (_) { /* 任何 pass 异常都不影响主循环 */ }
    level = name;
    syncProbe();
  }

  function evaluate() {
    const p = stats.p95;
    if (p > DOWN_MS) { downHits++; upHits = 0; }
    else if (p < UP_MS) { upHits++; downHits = 0; }
    else { downHits = 0; upHits = 0; }

    const idx = LEVELS.indexOf(level);
    if (downHits >= DOWN_HITS && idx > 0) {
      applyLevel(LEVELS[idx - 1], true);
      downHits = 0; upHits = 0;
    } else if (upHits >= UP_HITS && idx < LEVELS.length - 1) {
      applyLevel(LEVELS[idx + 1], true);
      downHits = 0; upHits = 0;
    }
  }

  function update(dt) {
    if (disposed) return;
    readInfo();                       // 读上一帧完整累积
    if (info?.reset) info.reset();    // 为本次渲染清零
    const frameMs = toFrameMs(dt);
    if (frameMs > 0) {
      const s = Math.min(frameMs, MAX_FRAME_MS);   // 尖峰钳到上限而非丢弃, 保住掉帧信号
      samples[cursor] = s;
      cursor = (cursor + 1) % WINDOW;
      if (sampleCount < WINDOW) sampleCount++;
      evalAccum += s;
      evalSamples++;
    }
    measure();
    syncProbe();
    if ((evalAccum >= EVAL_MS || evalSamples >= 20) && sampleCount > 0) {
      evalAccum = 0;
      evalSamples = 0;
      evaluate();
      syncProbe();
    }
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    try {
      bloom.forEach((p, i) => { if (typeof baseStrengths[i] === 'number') p.strength = baseStrengths[i]; });
      bokeh.forEach((p, i) => { p.enabled = baseDof[i]; });
      shadows.forEach((s, i) => setShadowSizeFor(s, baseShadowSizes[i]));
      resizeAll(baseRatio);
      if (info && baseAutoReset !== undefined) info.autoReset = baseAutoReset;
    } catch (_) { /* 清理失败不抛出 */ }
  }

  applyLevel('high', false);

  return {
    get level() { return level; },
    stats,
    update,
    dispose,
  };
}
