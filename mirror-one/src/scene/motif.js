import * as THREE from 'three';
import spec from '../../model-spec.json';

/**
 * 《镜面一·映射》主题特效层 —— 按手稿重建版
 *
 * 手稿构造: 单个封闭多边形体块 (尖顶五边形 + 矩形身), 表面被棱线划分成
 * 多块镜面区域; 火柴人是「映在镜面表面」的平面简笔人影, 姿态各不相同,
 * 分布在上部五边形面 / 下部矩形面 / 左右斜侧面; 外围 2 圈椭圆弧线。
 *
 *  1. onModel('figures') —— 给每个 plane 贴 CanvasTexture 简笔火柴人 (7 种姿态),
 *     暖白实体 / 冷蓝映像区分「内外反差、不同的反射」, 并做极缓慢呼吸。
 *  2. onModel('cell')    —— 体块与棱线换成镜面 PBR, 接住 PMREM 环境反射;
 *     棱线保持深色以读出「表面分成多块镜面」。
 *  3. 一条柔和暖白光带缓慢扫过正面镜面 (additive, 不参与倒影)。
 *  4. pulse = 缓慢呼吸 0.5 + 0.5 sin(0.55t)。
 *
 * 接口: { update(t, dt) -> pulse, hidden: Object3D[], onModel(name, group) }
 */
export function createMotif(scene, ctx) {
  const group = new THREE.Group();
  group.name = 'ReflectionMotif';
  scene.add(group);

  // ---------- 1. 简笔火柴人纹理 (7 种姿态) ----------
  const poses = [
    'stand', 'wave', 'sit', 'lie', 'stand', 'walk', 'stand',
  ];
  const poseTextures = {};
  for (const p of new Set(poses)) poseTextures[p] = makeFigureTexture(p);

  const warmMat = new THREE.MeshBasicMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide,
    color: 0xf3eee2, opacity: 0.90, blending: THREE.NormalBlending,
  });
  const coolMat = new THREE.MeshBasicMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide,
    color: 0x8fb8e0, opacity: 0.62, blending: THREE.AdditiveBlending,
  });

  // ---------- 2. 正面扫过的柔和暖白光带 ----------
  const bandMat = new THREE.MeshBasicMaterial({
    map: makeBandTexture(), transparent: true, depthWrite: false,
    blending: THREE.AdditiveBlending, side: THREE.DoubleSide, opacity: 0.14,
  });
  const band = new THREE.Mesh(new THREE.PlaneGeometry(17, 18), bandMat);
  band.position.set(0, 9, 6.78);
  band.renderOrder = 11;
  group.add(band);
  const hidden = [band];

  // ---------- 3. 模型钩子 ----------
  const figures = [];

  function onModel(name, modelGroup) {
    if (name === 'figures') {
      let i = 0;
      modelGroup.traverse((o) => {
        if (!o.isMesh || o.name.indexOf('fig_') !== 0) return;
        const pose = poses[i % poses.length];
        // 正面 (upper/lower) 暖白实体, 侧面映像偏冷蓝 —— 内外反差
        const isSide = o.name.indexOf('side') >= 0;
        const m = (isSide ? coolMat : warmMat).clone();
        m.map = poseTextures[pose];
        m.needsUpdate = true;
        o.material = m;
        o.castShadow = false;
        o.receiveShadow = false;
        o.renderOrder = 12;
        figures.push({ o, m, phase: i * 0.9, base: m.opacity });
        i++;
      });
      window.__mirrorFigures = figures.length;
    } else if (name === 'cell') {
      modelGroup.traverse((o) => {
        if (!o.isMesh || !o.material) return;
        if (o.name === 'mirror_body') {
          o.material = new THREE.MeshPhysicalMaterial({
            color: 0x8ba3bd, metalness: 0.86, roughness: 0.085,
            envMapIntensity: 1.75, clearcoat: 0.65, clearcoatRoughness: 0.14,
          });
        } else if (o.name.indexOf('seam_') === 0 || o.name.indexOf('edge_') === 0) {
          o.material = new THREE.MeshStandardMaterial({
            color: 0x1c2734, metalness: 0.72, roughness: 0.40, envMapIntensity: 1.1,
          });
        }
      });
    }
  }

  // ---------- 4. 呼吸脉动 ----------
  function update(t, dt) {
    bandMat.opacity = 0.11 + 0.05 * Math.sin(t * 0.4);
    band.position.y = 9 + 1.6 * Math.sin(t * 0.32);
    for (const f of figures) {
      f.m.opacity = f.base * (0.86 + 0.14 * Math.sin(t * 0.6 + f.phase));
    }
    return 0.5 + 0.5 * Math.sin(t * 0.55);
  }

  return { hidden, onModel, update };
}

/**
 * 简笔火柴人: 球头 + 线身 + 四肢, 透明背景, 白色线条。
 * 手稿里是画在镜面上的平面线条小人, 不是立体模型。
 */
function makeFigureTexture(pose) {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 384;
  const g = c.getContext('2d');
  g.clearRect(0, 0, 256, 384);
  g.strokeStyle = 'rgba(255,255,255,0.98)';
  g.fillStyle = 'rgba(255,255,255,0.10)';
  g.lineWidth = 7;
  g.lineCap = 'round';
  g.lineJoin = 'round';

  const head = (x, y, r) => { g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill(); g.stroke(); };
  const line = (x1, y1, x2, y2) => { g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2); g.stroke(); };

  if (pose === 'lie') {
    head(58, 212, 26);
    line(84, 212, 196, 212);
    line(120, 212, 140, 176);
    line(120, 212, 140, 250);
    line(196, 212, 222, 188);
    line(196, 212, 222, 238);
  } else if (pose === 'sit') {
    head(128, 96, 28);
    line(128, 124, 128, 224);
    line(128, 156, 76, 196);
    line(128, 156, 180, 190);
    line(128, 224, 82, 262);
    line(128, 224, 178, 262);
  } else {
    const lean = pose === 'walk' ? 12 : 0;
    head(128 + lean, 84, 29);
    line(128 + lean, 113, 128, 220);            // 躯干
    if (pose === 'wave') {
      line(128, 142, 72, 168);
      line(128, 142, 190, 78);                 // 举起的手
    } else if (pose === 'walk') {
      line(128, 142, 70, 180);
      line(128, 142, 182, 160);
    } else {
      line(128, 142, 74, 196);
      line(128, 142, 182, 196);
    }
    if (pose === 'walk') {
      line(128, 220, 84, 306);
      line(128, 220, 176, 292);
    } else {
      line(128, 220, 92, 312);
      line(128, 220, 166, 312);
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function makeBandTexture() {
  const c = document.createElement('canvas');
  c.width = 64; c.height = 256;
  const g = c.getContext('2d');
  const grad = g.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0.00, 'rgba(255,246,224,0)');
  grad.addColorStop(0.42, 'rgba(255,246,224,0.10)');
  grad.addColorStop(0.50, 'rgba(255,250,236,0.55)');
  grad.addColorStop(0.58, 'rgba(255,246,224,0.10)');
  grad.addColorStop(1.00, 'rgba(255,246,224,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 256);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
