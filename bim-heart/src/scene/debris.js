import * as THREE from 'three';
import { ringHeight } from './heartbeat.js';
import { applySnowCoat } from './cinematic.js';

// ============================================================
// JS 版波高采样 —— 与 ocean.js 顶点着色器的波形逐项对应,
// 使残骸能真正贴着 shader 生成的波浪漂浮 (而非各算各的)。
// ============================================================
const fract = (x) => x - Math.floor(x);

function hash21(x, z) {
  return fract(Math.sin(x * 127.1 + z * 311.7) * 43758.5453123);
}

function vnoise(x, z) {
  const ix = Math.floor(x), iz = Math.floor(z);
  const fx = x - ix, fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx);
  const uz = fz * fz * (3 - 2 * fz);
  const a = hash21(ix, iz);
  const b = hash21(ix + 1, iz);
  const c = hash21(ix, iz + 1);
  const d = hash21(ix + 1, iz + 1);
  return (a + (b - a) * ux) * (1 - uz) + (c + (d - c) * ux) * uz;
}

function fbm(x, z) {
  let v = 0, amp = 0.5;
  for (let i = 0; i < 4; i++) {
    v += amp * vnoise(x, z);
    x *= 2.03; z *= 2.03; amp *= 0.5;
  }
  return v;
}

// 与 ocean.js 七层 Gerstner 波参数一致 (含方向抖动种子与碎浪门控)
const WAVES = [
  { dir: [ 1.0,  0.3], steep: 0.075, wavelength: 52.0, speed: 0.65, pA:  1.00, pB:  0.35, jit:  0.0 },
  { dir: [-0.6,  1.0], steep: 0.055, wavelength: 33.0, speed: 0.72, pA: -0.80, pB:  0.60, jit:  9.1 },
  { dir: [ 0.8, -0.7], steep: 0.040, wavelength: 21.0, speed: 0.85, pA:  0.65, pB: -0.90, jit: 18.2 },
  { dir: [-1.0, -0.2], steep: 0.028, wavelength: 13.0, speed: 1.00, pA: -0.55, pB:  1.00, jit: 27.3 },
  { dir: [ 0.35, 1.0], steep: 0.020, wavelength: 12.0, speed: 1.15, pA:  0.90, pB:  0.75, jit: 36.4 },
  { dir: [-0.9, -0.45],steep: 0.014, wavelength: 10.0, speed: 1.30, pA: -0.70, pB: -0.80, jit: 45.5 },
  { dir: [ 0.2, -1.0], steep: 0.012, wavelength:  7.0, speed: 1.50, pA:  0.00, pB:  1.30, jit: -1, chop: true },
];

const sstep = (a, b, x) => {
  const k = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return k * k * (3 - 2 * k);
};

export function sampleWaveHeight(x, z, t) {
  // 两级域扭曲
  const warpLoX = fbm(x * 0.011 + t * 0.03, z * 0.011) - 0.5;
  const warpLoZ = fbm(x * 0.011 + 37.2, z * 0.011 + t * 0.026) - 0.5;
  const warpHiX = vnoise(x * 0.048 + t * 0.06, z * 0.048 + 13.4) - 0.5;
  const warpHiZ = vnoise(x * 0.048 + 8.9, z * 0.048 - t * 0.055) - 0.5;
  const px = x + warpLoX * 30.0 + warpHiX * 11.0;
  const pz = z + warpLoZ * 30.0 + warpHiZ * 11.0;

  // 波群包络 + 共享相位扰动
  let group = 0.30 + 1.10 * vnoise(x * 0.0065 + t * 0.012, z * 0.0065 - t * 0.008);
  group = Math.min(1.6, Math.max(0.2, group));
  const phLo = (vnoise(x * 0.018 + t * 0.02, z * 0.018 + 4.7) - 0.5) * 5.2;
  const phHi = (vnoise(x * 0.041 + 11.3, z * 0.041 - t * 0.026) - 0.5) * 3.6;
  const chopGate = sstep(0.42, 0.72, vnoise(x * 0.02 - t * 0.01, z * 0.02 - t * 0.008));

  let y = 0;
  for (const w of WAVES) {
    const len = Math.hypot(w.dir[0], w.dir[1]);
    let dx = w.dir[0] / len, dz = w.dir[1] / len;
    if (w.jit >= 0) {
      const a = (vnoise(x * 0.013 + w.jit, z * 0.013 + t * 0.010) - 0.5) * 0.9;
      const ca = Math.cos(a), sa = Math.sin(a);
      const rx = ca * dx - sa * dz;
      dz = sa * dx + ca * dz;
      dx = rx;
    }
    const k = 6.2831853 / w.wavelength;
    const c = Math.sqrt(9.8 / k) * w.speed;
    const f = k * (dx * px + dz * pz - c * t) + phLo * w.pA + phHi * w.pB;
    y += (w.steep / k) * group * (w.chop ? chopGate : 1) * Math.sin(f);
  }
  y += (fbm(x * 0.018 + t * 0.02, z * 0.018 + t * 0.02) - 0.5) * 0.9 * group;
  y += ringHeight(x, z, t);   // 心跳环波: 残骸随整片海一起被心推动
  return y;
}

// 确定性伪随机
function pseudo(seed) {
  return fract(Math.sin(seed * 12.9898 + 78.233) * 43758.5453);
}

// 断裂柱: 顶面向中心塌陷 + 随机参差 —— 断柱的破损截面, 不是尖顶
function makeBrokenPillar(w, h, d, seed) {
  const geo = new THREE.BoxGeometry(w, h, d, 3, 5, 3);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i);
    if (y > h * 0.45) {
      const x = pos.getX(i), z = pos.getZ(i);
      const edge = Math.min(1, Math.hypot(x / (w / 2), z / (d / 2)));
      const p = pseudo(seed + i * 0.37);
      pos.setY(i, y - h * (0.06 + 0.16 * (1 - edge) + 0.10 * p));
      pos.setX(i, x + (pseudo(seed + i * 0.71) - 0.5) * w * 0.12);
      pos.setZ(i, z + (pseudo(seed + i * 1.13) - 0.5) * d * 0.12);
    }
  }
  geo.computeVertexNormals();
  return geo;
}

// 断梁: 两端参差破损
function makeBrokenBeam(len, thick, seed) {
  const geo = new THREE.BoxGeometry(len, thick, thick, 4, 1, 1);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    if (Math.abs(x) > len * 0.45) {
      const p = pseudo(seed + i * 0.53);
      pos.setX(i, x - Math.sign(x) * p * len * 0.12);
      pos.setY(i, pos.getY(i) + (pseudo(seed + i * 0.91) - 0.5) * thick * 0.5);
    }
  }
  geo.computeVertexNormals();
  return geo;
}

// 残骸布局: 大范围环形随机散布 —— 中心留出空地给主建筑,
// 从近处到远方雾中都有分布, 让画面有广漠感而不是挤成一圈。
// 用确定性伪随机, 保证每次刷新布局一致 (便于构图与 QA)。
// draft 为吃水偏移 (负值 = 部分沉入水中), spin 为缓慢自转。
const DEBRIS_COUNT = 30;

const SPECS = (() => {
  const list = [];
  for (let i = 0; i < DEBRIS_COUNT; i++) {
    const s = i * 17.13 + 3.7;

    // 角度: 均匀铺满一圈 + 扰动, 避免规则感又不会局部挤成一堆
    const angle = (i / DEBRIS_COUNT) * Math.PI * 2 + (pseudo(s) - 0.5) * 0.85;
    // 半径: 24~136, 幂次让分布略偏向外圈, 远处残骸融进雾里做剪影
    const r = 24 + Math.pow(pseudo(s + 1.31), 0.82) * 112;
    const x = Math.cos(angle) * r;
    const z = Math.sin(angle) * r;

    const pillar = pseudo(s + 2.07) > 0.4;   // 柱 : 梁 ≈ 6 : 4
    let w, h, d;
    if (pillar) {
      w = 1.6 + pseudo(s + 3.1) * 1.8;
      h = 5.0 + pseudo(s + 4.2) * 9.0;
      d = w * (0.85 + pseudo(s + 5.3) * 0.25);
    } else {
      w = 8.0 + pseudo(s + 3.1) * 13.0;      // 这里 w 是梁的长度
      h = 1.2 + pseudo(s + 4.2) * 0.8;
      d = h;
    }

    list.push({
      type: pillar ? 'pillar' : 'beam',
      x, z, w, h, d,
      draft: -(0.15 + pseudo(s + 6.4) * 0.65),
      rx: (pseudo(s + 7.5) - 0.5) * 0.5,
      ry: pseudo(s + 8.6) * Math.PI * 2,
      rz: (pseudo(s + 9.7) - 0.5) * 0.5,
      spin: (pseudo(s + 10.8) - 0.5) * 0.024,
    });
  }
  return list;
})();

export function createDebris(scene, maps) {
  const group = new THREE.Group();
  group.name = 'FloatingDebris';
  // 冷灰混凝土, 程序化微表面打破纯色塑料感
  const mat = new THREE.MeshStandardMaterial({
    color: 0x5b697a, roughness: 0.82, metalness: 0.06,
    normalMap: maps ? maps.normalMap : null,
    normalScale: new THREE.Vector2(0.3, 0.3),
    roughnessMap: maps ? maps.roughnessMap : null,
  });

  const pieces = SPECS.map((s, i) => {
    const geo = s.type === 'pillar'
      ? makeBrokenPillar(s.w, s.h, s.d, i * 7.3 + 1.7)
      : makeBrokenBeam(s.w, s.h, i * 7.3 + 1.7);
    // 逐块微调色差与粗糙度, 消除复制粘贴感
    const m = mat.clone();
    m.color.multiplyScalar(0.86 + pseudo(i * 3.7 + 2.2) * 0.26);
    m.roughness = 0.76 + pseudo(i * 5.1 + 1.1) * 0.14;
    applySnowCoat(m, 0.38 + pseudo(i * 6.3 + 4.4) * 0.22);   // 厚雪: 逐块厚度不一
    const mesh = new THREE.Mesh(geo, m);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
    return { mesh, ...s };
  });
  scene.add(group);

  return {
    update(t) {
      const eps = 1.2;   // 坡度差分步长
      for (const p of pieces) {
        const h  = sampleWaveHeight(p.x, p.z, t);
        const hx = sampleWaveHeight(p.x + eps, p.z, t) - h;
        const hz = sampleWaveHeight(p.x, p.z + eps, t) - h;
        p.mesh.position.set(p.x, h + p.draft, p.z);
        p.mesh.rotation.set(
          p.rx + hz * 0.22,   // 随波俯仰
          p.ry + t * p.spin,  // 缓慢自转
          p.rz - hx * 0.22    // 随波横摇
        );
      }
    },
  };
}
