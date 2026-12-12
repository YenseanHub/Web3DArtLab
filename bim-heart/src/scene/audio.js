// 程序化环境声: 远浪 + 风 + 心跳 thump + 偶发混凝土低吱。
// 零外部资源, 默认静音; 首次开启在用户手势内创建 AudioContext。

export function createAudio() {
  let ctx = null;
  let master = null;
  let enabled = false;
  let creakTimer = 0;

  function noiseBuffer(seconds) {
    const len = Math.floor(ctx.sampleRate * seconds);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      // 棕噪声: 积分白噪声, 听感更接近远浪而非嘶嘶白噪
      const w = Math.random() * 2 - 1;
      last = (last + 0.02 * w) / 1.02;
      d[i] = last * 3.5;
    }
    return buf;
  }

  function build() {
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    master = ctx.createGain();
    master.gain.value = 0;
    master.connect(ctx.destination);

    // 浪: 棕噪声 -> 低通, 滤波频率与音量被极慢 LFO 推涌
    const surf = ctx.createBufferSource();
    surf.buffer = noiseBuffer(4);
    surf.loop = true;
    const surfFilter = ctx.createBiquadFilter();
    surfFilter.type = 'lowpass';
    surfFilter.frequency.value = 320;
    surfFilter.Q.value = 0.4;
    const surfGain = ctx.createGain();
    surfGain.gain.value = 0.16;
    surf.connect(surfFilter).connect(surfGain).connect(master);
    surf.start();

    const swell = ctx.createOscillator();
    swell.frequency.value = 0.07;
    const swellDepth = ctx.createGain();
    swellDepth.gain.value = 0.07;
    swell.connect(swellDepth).connect(surfGain.gain);
    swell.start();
    const swellFilter = ctx.createGain();
    swellFilter.gain.value = 140;
    swell.connect(swellFilter).connect(surfFilter.frequency);

    // 风: 另一路棕噪声 -> 带通, 更高更稀
    const wind = ctx.createBufferSource();
    wind.buffer = noiseBuffer(3);
    wind.loop = true;
    const windFilter = ctx.createBiquadFilter();
    windFilter.type = 'bandpass';
    windFilter.frequency.value = 700;
    windFilter.Q.value = 0.8;
    const windGain = ctx.createGain();
    windGain.gain.value = 0.035;
    wind.connect(windFilter).connect(windGain).connect(master);
    wind.start();
    const gust = ctx.createOscillator();
    gust.frequency.value = 0.045;
    const gustDepth = ctx.createGain();
    gustDepth.gain.value = 0.02;
    gust.connect(gustDepth).connect(windGain.gain);
    gust.start();
  }

  function setEnabled(on) {
    enabled = on;
    if (on && !ctx) build();
    if (!ctx) return;
    if (on && ctx.state === 'suspended') ctx.resume();
    const t = ctx.currentTime;
    master.gain.cancelScheduledValues(t);
    master.gain.setTargetAtTime(on ? 0.9 : 0, t, on ? 1.2 : 0.4);
    if (on) scheduleCreak();
  }

  // 心跳: lub-dub 双低频 thump, 与 morph 收缩期同步
  function thump() {
    if (!enabled || !ctx) return;
    const t0 = ctx.currentTime;
    const hit = (at, freq, peak, dur) => {
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, at);
      osc.frequency.exponentialRampToValueAtTime(28, at + dur);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, at);
      g.gain.exponentialRampToValueAtTime(peak, at + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
      osc.connect(g).connect(master);
      osc.start(at);
      osc.stop(at + dur + 0.05);
    };
    hit(t0, 58, 0.5, 0.22);
    hit(t0 + 0.24, 46, 0.3, 0.18);
  }

  // 混凝土低吱: 偶发带通噪声 burst
  function scheduleCreak() {
    clearTimeout(creakTimer);
    creakTimer = setTimeout(() => {
      if (!enabled || !ctx) return;
      const t0 = ctx.currentTime;
      const src = ctx.createBufferSource();
      src.buffer = noiseBuffer(1.4);
      const f = ctx.createBiquadFilter();
      f.type = 'bandpass';
      f.frequency.value = 150 + Math.random() * 90;
      f.Q.value = 9;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(0.05, t0 + 0.25);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + 1.3);
      src.connect(f).connect(g).connect(master);
      src.start(t0);
      scheduleCreak();
    }, 18000 + Math.random() * 24000);
  }

  return {
    get enabled() { return enabled; },
    setEnabled,
    thump,
  };
}
