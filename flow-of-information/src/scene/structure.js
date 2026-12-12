import * as THREE from 'three';
import { makeConcreteMaterial, worldUV } from './concrete.js';

/**
 * 手稿框架的程序化搭建 (纯 Three.js, 不再走 GLB 链路)。
 * 构造对照手稿:
 *   - 上下叠置的两个水平方形中空框架 (上层略小);
 *   - 一根穿心竖柱贯穿两层;
 *   - 长短不一的矩形长柱穿过框架四角与边中, 平截口 (建筑建构本身的形式);
 *   - 土木语汇: 变截面悬挑梁 (根部深端部浅) + 一品平面框架 (梁柱刚接、节点加腋);
 *   - 清水混凝土材质 (模板拼缝 / 对拉螺栓孔 / 骨料斑驳);
 *   - 外圈一道水平椭圆环 (地平线 · 圆环 · 环流)。
 * 返回 { group, beams, frames, core, ring, cantilevers, portalBeams } 供 flow.js 铺设信息流。
 */
export function createStructure(scene, S) {
  const group = new THREE.Group();
  group.name = 'ManuscriptStructure';
  scene.add(group);

  const mat = makeConcreteMaterial();
  const edgeMat = new THREE.LineBasicMaterial({
    color: S.edgeColor, transparent: true, opacity: S.edgeOpacity,
  });
  const solids = [];

  function addSolid(geo, x, y, z, info) {
    worldUV(geo);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(x, y, z);
    group.add(mesh);
    const edges = new THREE.LineSegments(new THREE.EdgesGeometry(geo, 28), edgeMat);
    edges.position.copy(mesh.position);
    group.add(edges);
    if (info) {
      mesh.userData.info = info;
      solids.push(mesh);
    }
    return mesh;
  }

  // ---------- 双层方形中空框架 ----------
  const frames = [];
  let kl = 0;
  for (const f of [S.upper, S.lower]) {
    const c = f.half - f.t / 2;           // 框架梁中心线半宽
    const len = f.half * 2;
    const inner = len - f.t * 2;
    const beamInfo = (L, i) => ({
      id: `KL-${++kl}(2)`, kind: '框架梁', section: '300x600', length: L,
      rebar: '4Φ22 + 2Φ20 HRB400', stirrup: 'Φ10@100/200',
      volume: (0.3 * 0.6 * L).toFixed(2), pour: `D+${10 + i}`,
      cure: `养护中 · 第${5 + (i % 4)}天`,
    });
    addSolid(new THREE.BoxGeometry(len, f.d, f.t), 0, f.y, c, beamInfo(len, kl));
    addSolid(new THREE.BoxGeometry(len, f.d, f.t), 0, f.y, -c, beamInfo(len, kl));
    addSolid(new THREE.BoxGeometry(f.t, f.d, inner), c, f.y, 0, beamInfo(inner, kl));
    addSolid(new THREE.BoxGeometry(f.t, f.d, inner), -c, f.y, 0, beamInfo(inner, kl));
    frames.push({ ...f, c, topY: f.y + f.d / 2 });
  }

  // ---------- 穿心竖柱 ----------
  const coreH = S.core.y1 - S.core.y0;
  addSolid(new THREE.BoxGeometry(S.core.half * 2, coreH, S.core.half * 2),
    0, (S.core.y0 + S.core.y1) / 2, 0, {
      id: 'KZ-1', kind: '穿心核心柱', section: '600x600', length: coreH,
      rebar: '12Φ22 HRB400', stirrup: 'Φ12@100 全高加密',
      volume: (0.36 * coreH).toFixed(2), pour: 'D+3',
      cure: '养护中 · 第9天', temp: '内62°C / 表41°C / 温差21°C ≤25°C 合格',
    });
  const core = {
    x: 0, z: 0, half: S.core.half,
    y0: S.core.y0, y1: S.core.y1, dir: 1,
  };

  // ---------- 长短不一的平截口矩形长柱 ----------
  const beams = [];
  for (const [bi, b] of S.beams.entries()) {
    const h = b.y1 - b.y0;
    addSolid(new THREE.BoxGeometry(b.w * 2, h, b.w * 2), b.x, (b.y0 + b.y1) / 2, b.z, {
      id: `Z-${bi + 1}`, kind: '框架柱', section: '500x500', length: h,
      rebar: '8Φ20 HRB400', stirrup: 'Φ12@100/200',
      volume: (0.25 * h).toFixed(2), pour: `D+${4 + bi * 2}`,
      cure: `养护中 · 第${6 + (bi % 3)}天`,
    });
    beams.push({ ...b, half: b.w });
  }

  // ---------- 一品平面框架: 梁柱刚接 + 节点加腋 ----------
  const portalBeams = [];
  for (const p of S.portals) {
    const alongX = p.plane === 'z';      // 梁沿 x (平面垂直 z) 或梁沿 z (平面垂直 x)
    const len = p.span[1] - p.span[0];
    const mid = (p.span[0] + p.span[1]) / 2;
    const geo = alongX
      ? new THREE.BoxGeometry(len, p.d, p.w)
      : new THREE.BoxGeometry(p.w, p.d, len);
    addSolid(geo, alongX ? mid : p.at, p.y, alongX ? p.at : mid, {
      id: portalBeams.length === 0 ? 'KL-3(2)' : 'KL-4(2)', kind: '一品框架梁',
      section: '300x600', length: len,
      rebar: '4Φ22 + 2Φ20 HRB400', stirrup: 'Φ10@100 节点加密',
      volume: (0.18 * len).toFixed(2), pour: 'D+18',
      cure: '养护中 · 第4天', note: '梁柱刚接 · 节点加腋2.4x1.8',
    });
    // 加腋: 梁底三角形腋板, 两端向内伸入跨中
    for (const end of [0, 1]) {
      const sign = end === 0 ? 1 : -1;
      const root = p.span[end] + sign * p.colHalf;
      const hGeo = makeHaunch(p.haunchL, p.haunchH, p.w);
      worldUV(hGeo);
      const hMesh = new THREE.Mesh(hGeo, mat);
      hMesh.userData.info = {
        id: `JY-${portalBeams.length + 1}-${end + 1}`, kind: '节点加腋',
        section: '2400x1800 腋板', length: p.haunchL,
        rebar: '腋筋 4Φ16 随梁锚入', stirrup: '随梁箍',
        volume: (0.5 * p.haunchL * p.haunchH * p.w).toFixed(2), pour: 'D+18 同梁',
        cure: '养护中 · 第4天',
      };
      solids.push(hMesh);
      const edges = new THREE.LineSegments(new THREE.EdgesGeometry(hGeo, 28), edgeMat);
      if (alongX) {
        hMesh.position.set(root, p.y - p.d / 2, p.at);
        hMesh.rotation.y = end === 0 ? 0 : Math.PI;
      } else {
        hMesh.position.set(p.at, p.y - p.d / 2, root);
        hMesh.rotation.y = end === 0 ? -Math.PI / 2 : Math.PI / 2;
      }
      edges.position.copy(hMesh.position);
      edges.rotation.copy(hMesh.rotation);
      group.add(hMesh, edges);
    }
    portalBeams.push({
      x: alongX ? mid : p.at, y: p.y, z: alongX ? p.at : mid,
      dirX: alongX ? 1 : 0, dirZ: alongX ? 0 : 1,
      len, w: p.w, d: p.d, topY: p.y + p.d / 2,
      nX: alongX ? 0 : 1, nZ: alongX ? 1 : 0,
    });
  }

  // ---------- 变截面悬挑梁: 顶平、底斜, 根深入浅 ----------
  const cantilevers = [];
  for (const q of S.cantilevers) {
    const geo = makeTaperedBeam(q.len, q.w, q.d0, q.d1);
    worldUV(geo);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(q.from[0], q.from[1], q.from[2]);
    mesh.rotation.y = Math.atan2(-q.dir[1], q.dir[0]);
    mesh.userData.info = {
      id: `XL-${cantilevers.length + 1}`, kind: '悬挑梁',
      section: '300x600 (根部700)', length: q.len,
      rebar: '上部 6Φ25 通长锚入', stirrup: 'Φ10@100 全跨加密',
      volume: (0.3 * (q.d0 + q.d1) / 2 * q.len).toFixed(2), pour: `D+${22 + cantilevers.length}`,
      cure: `养护中 · 第${3 + (cantilevers.length % 3)}天`,
      note: '变截面 · 顶平底斜 · 挑端自由',
    };
    solids.push(mesh);
    const edges = new THREE.LineSegments(new THREE.EdgesGeometry(geo, 28), edgeMat);
    edges.position.copy(mesh.position);
    edges.rotation.copy(mesh.rotation);
    group.add(mesh, edges);
    cantilevers.push({
      x: q.from[0], y: q.from[1], z: q.from[2],
      dirX: q.dir[0], dirZ: q.dir[1],
      len: q.len, w: q.w, d0: q.d0, d1: q.d1, topY: q.from[1],
    });
  }

  // ---------- 地平线椭圆环 ----------
  const R = S.ring;
  const ringGeo = new THREE.TorusGeometry(R.radius, R.tube, 8, 220);
  const ringMat = new THREE.MeshBasicMaterial({
    color: 0x7fd8f2, transparent: true, opacity: R.opacity,
    blending: THREE.AdditiveBlending, depthWrite: false,
  });
  const ringMesh = new THREE.Mesh(ringGeo, ringMat);
  ringMesh.rotation.x = Math.PI / 2;
  ringMesh.scale.set(R.scale[0], R.scale[1], 1);
  ringMesh.position.y = R.y;
  group.add(ringMesh);
  const ring = {
    y: R.y,
    rx: R.radius * R.scale[0],
    rz: R.radius * R.scale[1],
  };

  return { group, beams, frames, core, ring, cantilevers, portalBeams, solids, material: mat, edgeMat };
}

/**
 * 变截面悬挑梁: 局部 +X 为挑出方向, 顶面 y=0 平直,
 * 底面由根部 -d0 线性收至端部 -d1 (呼应弯矩图的 tapered 梁)。
 */
function makeTaperedBeam(len, w, d0, d1) {
  const h = w / 2;
  const r0t = [0, 0, -h], r1t = [0, 0, h], r0b = [0, -d0, -h], r1b = [0, -d0, h];
  const t0t = [len, 0, -h], t1t = [len, 0, h], t0b = [len, -d1, -h], t1b = [len, -d1, h];
  const pos = [];
  const quad = (a, b, c, d) => { pos.push(...a, ...b, ...c, ...a, ...c, ...d); };
  quad(r0t, r1t, t1t, t0t);       // 顶
  quad(r0b, t0b, t1b, r1b);       // 斜底
  quad(r0t, t0t, t0b, r0b);       // 侧 -z
  quad(r1t, r1b, t1b, t1t);       // 侧 +z
  quad(r0t, r0b, r1b, r1t);       // 根端面
  quad(t0t, t1t, t1b, t0b);       // 挑端端面
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.computeVertexNormals();
  return geo;
}

/** 节点加腋: 直角三角形腋板, 沿 +X 伸入梁跨、向下贴柱, 厚度 w */
function makeHaunch(L, H, w) {
  const h = w / 2;
  const A = [0, 0], B = [L, 0], C = [0, -H];
  const pos = [];
  const tri = (a, b, c, z) => { pos.push(a[0], a[1], z, b[0], b[1], z, c[0], c[1], z); };
  const quad = (a, b, z0, z1) => {
    pos.push(a[0], a[1], z0, b[0], b[1], z0, b[0], b[1], z1);
    pos.push(a[0], a[1], z0, b[0], b[1], z1, a[0], a[1], z1);
  };
  tri(A, B, C, -h);
  tri(A, C, B, h);
  quad(B, A, -h, h);
  quad(C, B, -h, h);
  quad(A, C, -h, h);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.computeVertexNormals();
  return geo;
}

