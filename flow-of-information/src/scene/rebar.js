import * as THREE from 'three';

/**
 * 钢筋 X-ray 层: 柱内纵筋 + 箍环、梁内纵筋 + 箍筋、悬挑梁随坡度底筋,
 * 合并为单一 LineSegments (一次 draw call)。开启时混凝土半透明、钢筋亮起。
 */
export function createRebar(scene, structure, T) {
  const pos = [];
  const seg = (a, b) => { pos.push(...a, ...b); };
  const inset = 0.1;

  // 方形柱: 8 纵筋 (4 角 + 4 边中) + 箍环 @200
  function column(x, z, half, y0, y1) {
    const i = half - inset;
    const bars = [[-i, -i], [i, -i], [i, i], [-i, i], [-i, 0], [i, 0], [0, -i], [0, i]];
    for (const [bx, bz] of bars) seg([x + bx, y0 + 0.3, z + bz], [x + bx, y1 - 0.3, z + bz]);
    const s = half - 0.05;
    for (let y = y0 + 0.4; y < y1 - 0.3; y += 0.35) {
      const q = [[-s, -s], [s, -s], [s, s], [-s, s]];
      for (let k = 0; k < 4; k++) {
        const a = q[k], b = q[(k + 1) % 4];
        seg([x + a[0], y, z + a[1]], [x + b[0], y, z + b[1]]);
      }
    }
  }
  for (const b of structure.beams) column(b.x, b.z, b.half, b.y0, b.y1);
  column(structure.core.x, structure.core.z, structure.core.half, structure.core.y0, structure.core.y1);

  // 矩形梁: 4 纵筋 + 箍筋 @200; axis='x'|'z'; depthFn 支持变截面
  function beam(cx, cy, cz, len, w, d, axis, depthFn, rotY = 0, ox = 0, oz = 0) {
    const hw = w / 2 - inset;
    const local = (u, v, t) => {
      // u 沿跨, v 竖向偏移(顶为0), t 横向
      const X = u, Y = v, Z = t;
      const c = Math.cos(rotY), s = Math.sin(rotY);
      return [cx + ox + X * c + Z * s, cy + Y, cz + oz - X * s + Z * c];
    };
    const L = len;
    const top = -inset;
    for (const t of [-hw, hw]) {
      seg(local(0.2, top, t), local(L - 0.2, top, t));
      // 底筋随坡度
      for (let u = 0.2; u < L - 0.4; u += 0.5) {
        seg(local(u, -(depthFn ? depthFn(u) : d) + inset, t),
          local(Math.min(u + 0.5, L - 0.2), -(depthFn ? depthFn(Math.min(u + 0.5, L - 0.2)) : d) + inset, t));
      }
    }
    for (let u = 0.3; u < L - 0.2; u += 0.35) {
      // 箍筋矩形: 顶 top, 底 = -(depth-2*inset)
      const bot = -(depthFn ? depthFn(u) : d) + inset;
      const r = [[top, -hw], [top, hw], [bot, hw], [bot, -hw]];
      for (let k = 0; k < 4; k++) {
        const a = r[k], b = r[(k + 1) % 4];
        seg(local(u, a[0], a[1]), local(u, b[0], b[1]));
      }
    }
  }
  // 双层框架梁
  for (const f of structure.frames) {
    const len = f.half * 2, inner = len - f.t * 2;
    beam(0, f.y + f.d / 2, f.c, len, f.t, f.d, 'x');
    beam(0, f.y + f.d / 2, -f.c, len, f.t, f.d, 'x');
    beam(f.c, f.y + f.d / 2, -inner / 2, inner, f.t, f.d, 'z', null, -Math.PI / 2);
    beam(-f.c, f.y + f.d / 2, -inner / 2, inner, f.t, f.d, 'z', null, -Math.PI / 2);
  }
  // 一品框架梁
  for (const p of structure.portalBeams) {
    if (p.dirX) beam(p.x - p.len / 2, p.topY, p.z, p.len, p.w, p.d, 'x');
    else beam(p.x, p.topY, p.z - p.len / 2, p.len, p.w, p.d, 'z', null, -Math.PI / 2);
  }
  // 悬挑梁 (变截面, 局部 +X 挑出)
  for (const q of structure.cantilevers) {
    const rotY = Math.atan2(-q.dirZ, q.dirX);
    beam(0, q.topY, 0, q.len, q.w, q.d0, 'x',
      (u) => q.d0 + (q.d1 - q.d0) * (u / q.len), rotY, q.x, q.z);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  const mat = new THREE.LineBasicMaterial({
    color: 0x66c4e4, transparent: true, opacity: 0, depthWrite: false,
  });
  const lines = new THREE.LineSegments(geo, mat);
  lines.frustumCulled = false;
  lines.renderOrder = 11;
  scene.add(lines);

  const concrete = structure.material;
  const edges = structure.edgeMat;
  const baseEdge = edges.opacity;

  function update(dt, on) {
    const k = 1 - Math.exp(-dt * 6);
    mat.opacity += ((on ? 0.5 : 0) - mat.opacity) * k;
    concrete.opacity += ((on ? 0.16 : 1) - concrete.opacity) * k;
    concrete.transparent = concrete.opacity < 0.999;
    concrete.depthWrite = !concrete.transparent;
    edges.opacity += ((on ? baseEdge * 0.35 : baseEdge) - edges.opacity) * k;
    lines.visible = mat.opacity > 0.01;
  }

  return { update };
}
