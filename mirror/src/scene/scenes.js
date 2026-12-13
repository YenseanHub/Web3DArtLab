import * as THREE from 'three';

/**
 * 《镜面一·映射》双面叙事场景贴图源。
 * 每个面一对场景: 外 = 工作上光鲜的一面 (金亮), 内 = 不为人知的心酸 (灰冷 + 一点暖灯)。
 * 外壳为半透单向镜: 表面印外部场景, 同时透见内部场景, 形成同视角反差。
 * 全部程序化 Canvas 插画 (剪影 + 道具 + 光晕), 不引外部素材。
 */
const W = 512, H = 400;
const GOLD = '#ffd98a', CREAM = '#fff6e0', COLD = '#8b96a4', DIM = '#5b6470', LAMP = '#ffb469';

function canvas() {
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const g = c.getContext('2d');
  g.lineCap = 'round';
  g.lineJoin = 'round';
  return [c, g];
}

function glow(g, x, y, r, color, a = 0.5) {
  const gr = g.createRadialGradient(x, y, 0, x, y, r);
  gr.addColorStop(0, color);
  gr.addColorStop(1, 'rgba(0,0,0,0)');
  g.save();
  g.globalAlpha = a;
  g.fillStyle = gr;
  g.fillRect(x - r, y - r, r * 2, r * 2);
  g.restore();
}

// 剪影小人: h 为身高, pose 决定四肢
function fig(g, x, y, h, pose, c) {
  g.save();
  g.strokeStyle = c; g.fillStyle = c;
  g.lineWidth = h * 0.085;
  const r = h * 0.11, hy = y - h + r;
  g.beginPath(); g.arc(x, hy, r, 0, Math.PI * 2); g.fill();
  const sy = hy + r, hip = y - h * 0.34;
  g.beginPath(); g.moveTo(x, sy); g.lineTo(x, hip); g.stroke();
  const arm = (ax, ay) => { g.beginPath(); g.moveTo(x, sy + h * 0.10); g.lineTo(ax, ay); g.stroke(); };
  const leg = (lx, ly) => { g.beginPath(); g.moveTo(x, hip); g.lineTo(lx, ly); g.stroke(); };
  if (pose === 'trophy') { arm(x - h * 0.22, sy + h * 0.02); arm(x + h * 0.20, sy - h * 0.22); leg(x - h * 0.12, y); leg(x + h * 0.12, y); }
  else if (pose === 'slump') { arm(x + h * 0.26, sy + h * 0.30); arm(x + h * 0.10, sy + h * 0.32); leg(x + h * 0.20, y); leg(x + h * 0.30, y - h * 0.02); }
  else if (pose === 'cheer') { arm(x - h * 0.24, sy - h * 0.20); arm(x + h * 0.24, sy - h * 0.20); leg(x - h * 0.12, y); leg(x + h * 0.12, y); }
  else if (pose === 'sit') { arm(x + h * 0.20, sy + h * 0.22); arm(x - h * 0.16, sy + h * 0.24); leg(x + h * 0.22, hip + h * 0.02); leg(x + h * 0.22, y); }
  else if (pose === 'point') { arm(x + h * 0.30, sy - h * 0.10); arm(x - h * 0.14, sy + h * 0.24); leg(x - h * 0.10, y); leg(x + h * 0.12, y); }
  else if (pose === 'crouch') { g.beginPath(); g.arc(x, y - h * 0.30, r, 0, Math.PI * 2); g.fill(); g.beginPath(); g.moveTo(x, y - h * 0.20); g.lineTo(x + h * 0.10, y - h * 0.05); g.stroke(); leg(x + h * 0.22, y); leg(x - h * 0.10, y); arm(x + h * 0.16, y - h * 0.22); }
  else if (pose === 'lean') { arm(x + h * 0.26, sy + h * 0.16); arm(x - h * 0.16, sy + h * 0.22); leg(x - h * 0.12, y); leg(x + h * 0.10, y); }
  else { arm(x - h * 0.18, sy + h * 0.26); arm(x + h * 0.18, sy + h * 0.26); leg(x - h * 0.12, y); leg(x + h * 0.12, y); }
  g.restore();
}

function rect(g, x, y, w, h, c) { g.fillStyle = c; g.fillRect(x, y, w, h); }
function line(g, x1, y1, x2, y2, c, w = 5) { g.strokeStyle = c; g.lineWidth = w; g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2); g.stroke(); }
function text(g, s, x, y, c, size = 26) { g.fillStyle = c; g.font = `${size}px "Noto Sans SC", "Microsoft YaHei", sans-serif`; g.textAlign = 'center'; g.fillText(s, x, y); }
function dot(g, x, y, r, c) { g.fillStyle = c; g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill(); }

// ---------------- 外部: 光鲜 ----------------
function award(g) {
  glow(g, 256, 60, 220, GOLD, 0.35);
  g.save(); g.globalAlpha = 0.30; g.fillStyle = CREAM;
  g.beginPath(); g.moveTo(256, 20); g.lineTo(150, 330); g.lineTo(362, 330); g.closePath(); g.fill(); g.restore();
  rect(g, 196, 300, 120, 46, GOLD);
  fig(g, 256, 300, 150, 'trophy', CREAM);
  rect(g, 282, 128, 26, 20, GOLD); line(g, 295, 148, 295, 160, GOLD, 6);
  for (const [x, y] of [[120, 90], [390, 110], [150, 200], [400, 230], [90, 280], [430, 300]]) dot(g, x, y, 4, CREAM);
  text(g, '优秀工程奖', 256, 382, GOLD, 28);
}
function group(g) {
  glow(g, 400, 70, 150, GOLD, 0.4);
  dot(g, 400, 70, 26, CREAM);
  for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2; line(g, 400 + Math.cos(a) * 34, 70 + Math.sin(a) * 34, 400 + Math.cos(a) * 48, 70 + Math.sin(a) * 48, GOLD, 4); }
  rect(g, 90, 60, 240, 44, GOLD); text(g, '竣工快乐', 210, 92, '#20242a', 28);
  line(g, 430, 120, 430, 330, GOLD, 6); line(g, 430, 120, 330, 150, GOLD, 6); line(g, 360, 142, 360, 190, GOLD, 4);
  fig(g, 150, 340, 130, 'cheer', CREAM); fig(g, 230, 340, 140, 'cheer', GOLD); fig(g, 310, 340, 125, 'cheer', CREAM);
}
function climb(g) {
  glow(g, 120, 300, 190, GOLD, 0.4);
  g.save(); g.fillStyle = CREAM; g.beginPath(); g.arc(120, 330, 46, Math.PI, 0); g.fill(); g.restore();
  line(g, 40, 250, 470, 250, GOLD, 10);
  line(g, 90, 250, 90, 340, GOLD, 6); line(g, 400, 250, 400, 340, GOLD, 6);
  fig(g, 256, 250, 140, 'stand', CREAM);
  g.save(); g.strokeStyle = CREAM; g.lineWidth = 8; g.beginPath(); g.arc(256, 118, 20, Math.PI, 0); g.stroke(); g.restore();
  line(g, 256, 160, 330, 120, GOLD, 4); line(g, 330, 120, 330, 90, GOLD, 4);
  text(g, '高空巡检 · 零事故', 256, 382, GOLD, 26);
}
function chart(g) {
  rect(g, 250, 70, 210, 150, 'rgba(255,246,224,0.16)');
  g.strokeStyle = GOLD; g.lineWidth = 7;
  g.beginPath(); g.moveTo(270, 190); g.lineTo(320, 160); g.lineTo(360, 175); g.lineTo(430, 95); g.stroke();
  line(g, 430, 95, 408, 100, GOLD, 7); line(g, 430, 95, 424, 118, GOLD, 7);
  fig(g, 150, 340, 160, 'point', CREAM);
  for (const x of [300, 340, 380, 420]) { g.save(); g.strokeStyle = CREAM; g.lineWidth = 5; g.beginPath(); g.arc(x, 350, 14, Math.PI * 1.1, Math.PI * 1.9); g.stroke(); g.restore(); }
  text(g, '增长 200%', 355, 250, GOLD, 28);
}
function sign(g) {
  glow(g, 256, 140, 170, CREAM, 0.35);
  rect(g, 150, 260, 212, 16, GOLD);
  fig(g, 180, 340, 150, 'lean', CREAM); fig(g, 330, 340, 150, 'lean', GOLD);
  line(g, 208, 232, 256, 244, CREAM, 8); line(g, 302, 232, 256, 244, GOLD, 8);
  rect(g, 236, 246, 40, 26, CREAM);
  for (const [x, y] of [[110, 90], [400, 80], [80, 200], [430, 190]]) { line(g, x - 10, y, x + 10, y, CREAM, 4); line(g, x, y - 10, x, y + 10, CREAM, 4); }
  text(g, '合作愉快', 256, 382, GOLD, 28);
}
function skyline(g) {
  glow(g, 380, 90, 150, GOLD, 0.4);
  dot(g, 380, 90, 24, CREAM);
  const bs = [[40, 180, 50], [100, 120, 44], [152, 210, 56], [216, 90, 48], [272, 160, 60], [340, 230, 46], [394, 140, 52], [452, 200, 40]];
  for (const [x, top, w] of bs) rect(g, x, top, w, 340 - top, 'rgba(255,217,138,0.75)');
  line(g, 240, 90, 240, 40, GOLD, 5); line(g, 240, 40, 320, 60, GOLD, 5); line(g, 300, 55, 300, 90, GOLD, 3);
  for (const [x, y] of [[120, 60], [160, 48]]) { g.save(); g.strokeStyle = CREAM; g.lineWidth = 3; g.beginPath(); g.arc(x, y, 8, Math.PI * 1.1, Math.PI * 1.9); g.stroke(); g.restore(); }
  text(g, '我们建起的城', 256, 382, CREAM, 26);
}

// ---------------- 内部: 心酸 ----------------
function latenight(g) {
  glow(g, 330, 210, 130, '#9fc4e8', 0.35);
  rect(g, 280, 170, 110, 74, '#9fc4e8'); rect(g, 320, 244, 26, 14, DIM);
  rect(g, 150, 258, 250, 14, DIM);
  fig(g, 210, 258, 120, 'slump', COLD);
  rect(g, 250, 238, 26, 20, COLD); line(g, 258, 230, 254, 218, DIM, 3); line(g, 268, 230, 272, 216, DIM, 3);
  g.save(); g.strokeStyle = COLD; g.lineWidth = 5; g.beginPath(); g.arc(110, 110, 34, 0, Math.PI * 2); g.stroke(); g.restore();
  line(g, 110, 110, 110, 88, COLD, 5); line(g, 110, 110, 128, 116, COLD, 5);
  text(g, '03:00', 110, 176, COLD, 26);
  text(g, '方案第 27 版', 330, 300, DIM, 24);
}
function callhome(g) {
  glow(g, 300, 200, 120, LAMP, 0.4);
  rect(g, 120, 280, 260, 40, DIM);
  fig(g, 220, 280, 130, 'sit', COLD);
  rect(g, 262, 196, 34, 52, LAMP);
  g.save(); g.fillStyle = '#20242a'; g.beginPath(); g.arc(279, 216, 7, 0, Math.PI * 2); g.fill(); g.restore();
  text(g, '妈，我挺好的', 256, 366, LAMP, 26);
  line(g, 180, 240, 160, 262, COLD, 6);
  rect(g, 148, 258, 20, 12, COLD);
}
function coldmeal(g) {
  for (let i = 0; i < 3; i++) rect(g, 120 + i * 30, 260 + i * 30, 260 - i * 60, 30, DIM);
  fig(g, 250, 290, 120, 'sit', COLD);
  rect(g, 292, 272, 34, 18, COLD); line(g, 300, 268, 316, 258, COLD, 3);
  g.save(); g.strokeStyle = COLD; g.lineWidth = 6; g.beginPath(); g.arc(180, 284, 16, Math.PI, 0); g.stroke(); g.restore();
  for (const [x, y] of [[110, 80], [170, 120], [330, 70], [400, 130], [250, 100]]) line(g, x, y, x - 8, y + 26, 'rgba(139,150,164,0.5)', 3);
  text(g, '盒饭凉了', 256, 382, COLD, 26);
}
function stairwell(g) {
  glow(g, 256, 70, 110, LAMP, 0.30);
  dot(g, 256, 70, 12, LAMP); line(g, 256, 20, 256, 58, DIM, 3);
  g.strokeStyle = DIM; g.lineWidth = 8;
  g.beginPath(); g.moveTo(90, 340); g.lineTo(150, 340); g.lineTo(150, 300); g.lineTo(210, 300); g.lineTo(210, 260); g.lineTo(270, 260); g.stroke();
  fig(g, 330, 340, 110, 'crouch', COLD);
  for (const [x, y, a] of [[390, 320, 0.3], [420, 300, -0.2], [400, 350, 0.1]]) { g.save(); g.translate(x, y); g.rotate(a); rect(g, -16, -10, 32, 20, 'rgba(139,150,164,0.6)'); g.restore(); }
  text(g, '就哭一会儿', 256, 386, DIM, 24);
}
function bills(g) {
  glow(g, 150, 150, 120, LAMP, 0.35);
  dot(g, 150, 150, 10, LAMP); line(g, 150, 60, 150, 140, DIM, 3);
  rect(g, 140, 268, 240, 14, DIM);
  fig(g, 220, 268, 120, 'slump', COLD);
  for (let i = 0; i < 4; i++) rect(g, 280 + i * 6, 250 - i * 5, 44, 6, COLD);
  rect(g, 340, 244, 30, 24, COLD);
  g.save(); g.translate(420, 150); g.rotate(0.06); rect(g, -40, -30, 80, 60, 'rgba(255,246,224,0.85)');
  g.fillStyle = '#c96a5a'; g.font = '16px "Noto Sans SC", sans-serif'; g.textAlign = 'center';
  g.fillText('爸爸', 0, -8); g.fillText('早点回家', 0, 12); g.restore();
  text(g, '房贷 · 学费 · 药费', 256, 366, DIM, 24);
}
function bulb(g) {
  glow(g, 256, 170, 150, LAMP, 0.35);
  line(g, 256, 20, 256, 140, DIM, 4);
  dot(g, 256, 170, 26, LAMP);
  g.save(); g.strokeStyle = LAMP; g.lineWidth = 4; g.beginPath(); g.arc(256, 170, 34, 0, Math.PI * 2); g.stroke(); g.restore();
  for (const [x, y] of [[210, 130], [300, 140], [280, 210]]) dot(g, x, y, 3, DIM);
  text(g, '留给自己的灯', 256, 330, DIM, 24);
}

const PAINT = {
  award, group, climb, chart, sign, skyline,
  latenight, callhome, coldmeal, stairwell, bills, bulb,
};

export const SCENE_BY_NAME = {
  out_front: 'award', out_right: 'group', out_left: 'climb',
  out_backright: 'chart', out_backleft: 'sign', out_top: 'skyline',
  in_front: 'latenight', in_right: 'callhome', in_left: 'coldmeal',
  in_backright: 'stairwell', in_backleft: 'bills', in_top: 'bulb',
};

const cache = {};
export function sceneTexture(key) {
  if (cache[key]) return cache[key];
  const [c, g] = canvas();
  PAINT[key](g);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  cache[key] = tex;
  return tex;
}
