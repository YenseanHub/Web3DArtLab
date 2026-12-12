// 心跳事件共享层: 主循环检测收缩期起点, 海面 shader 与残骸 JS 波高
// 共用同一组起跳时刻, 保证环波几何与残骸起伏严格同步。

export const beatState = {
  times: [-1e3, -1e3, -1e3],   // 最近三次起跳时刻 (clock 秒)
  cursor: 0,
};

export function registerBeat(t) {
  beatState.times[beatState.cursor] = t;
  beatState.cursor = (beatState.cursor + 1) % 3;
}

// 环波参数 —— 与 ocean.js 顶点着色器逐项一致
const RING_SPEED = 13.0;
const RING_LIFE = 40.0;

export function ringHeight(x, z, t, cx = -1.6, cz = 1.2) {
  const d = Math.hypot(x - cx, z - cz);
  let y = 0;
  for (const bt of beatState.times) {
    const age = t - bt;
    if (age <= 0 || age >= RING_LIFE) continue;
    const r = age * RING_SPEED;
    const width = 5.0 + r * 0.07;
    const g = Math.exp(-((d - r) ** 2) / (2 * width * width));
    // 渐强: 源处极轻, 推进到中海逐渐饱满, 远端融入雾前淡出
    const grow = smooth(3, 45, r) * (1 - smooth(200, 430, r));
    const amp = 0.16 * grow * Math.exp(-age * 0.09);
    y += amp * g;
  }
  return y;
}

function smooth(a, b, x) {
  const k = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return k * k * (3 - 2 * k);
}

// 收缩期过阈检测 (带不应期, 一次心跳只记一击)
export function detectBeat(beat, prev, t, lastT) {
  return prev < 0.3 && beat >= 0.3 && t - lastT > 0.35;
}
