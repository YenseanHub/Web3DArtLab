// 几何圆滑: 位置焊接 -> 边界保护的 Laplacian 圆滑 -> 跨缝平滑法线。
// 用于心脏弯管: 消除低模折面与法线缝造成的"断裂"感。
// morph delta 场施加同一算子, 保证心跳变形与圆滑后的基几何一致。

export function smoothGeometry(geo, iterations = 2, lambda = 0.4) {
  const pos = geo.attributes.position;
  const count = pos.count;
  if (!geo.index || count < 4) return geo;

  // 按位置焊接 (保留 uv/原属性不动, 只建立共享拓扑)
  const keyOf = (x, y, z) => `${x.toFixed(3)},${y.toFixed(3)},${z.toFixed(3)}`;
  const map = new Map();
  const vid = new Int32Array(count);
  const uniq = [];
  for (let i = 0; i < count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const k = keyOf(x, y, z);
    let id = map.get(k);
    if (id === undefined) { id = uniq.length; map.set(k, id); uniq.push([x, y, z]); }
    vid[i] = id;
  }
  const U = uniq.length;

  // 邻接 + 边界检测 (只属于一个面的边 => 开口边缘, 钉住不缩)
  const idx = geo.index.array;
  const adj = Array.from({ length: U }, () => new Set());
  const edgeCount = new Map();
  const edgeKey = (a, b) => (a < b ? a * U + b : b * U + a);
  for (let t = 0; t < idx.length; t += 3) {
    const a = vid[idx[t]], b = vid[idx[t + 1]], c = vid[idx[t + 2]];
    adj[a].add(b); adj[a].add(c);
    adj[b].add(a); adj[b].add(c);
    adj[c].add(a); adj[c].add(b);
    for (const [p, q] of [[a, b], [b, c], [c, a]]) {
      const k = edgeKey(p, q);
      edgeCount.set(k, (edgeCount.get(k) || 0) + 1);
    }
  }
  const pinned = new Uint8Array(U);
  for (const [k, n] of edgeCount) {
    if (n === 1) {
      const a = Math.floor(k / U), b = k % U;
      pinned[a] = 1; pinned[b] = 1;
    }
  }

  // 场: 基位置 + 各 morph delta (焊接点取首次出现值)
  const morphs = geo.morphAttributes.position || [];
  const fields = [uniq];
  for (const m of morphs) {
    const f = Array.from({ length: U }, () => [0, 0, 0]);
    const seen = new Uint8Array(U);
    for (let i = 0; i < count; i++) {
      const id = vid[i];
      if (!seen[id]) {
        seen[id] = 1;
        f[id] = [m.getX(i), m.getY(i), m.getZ(i)];
      }
    }
    fields.push(f);
  }

  for (let it = 0; it < iterations; it++) {
    for (const f of fields) {
      const next = f.map((p, i) => {
        if (pinned[i] || adj[i].size === 0) return p.slice();
        let sx = 0, sy = 0, sz = 0;
        for (const j of adj[i]) { sx += f[j][0]; sy += f[j][1]; sz += f[j][2]; }
        const n = adj[i].size;
        return [
          p[0] + lambda * (sx / n - p[0]),
          p[1] + lambda * (sy / n - p[1]),
          p[2] + lambda * (sz / n - p[2]),
        ];
      });
      for (let i = 0; i < U; i++) f[i] = next[i];
    }
  }

  // 写回基位置与 morph
  for (let i = 0; i < count; i++) {
    const p = fields[0][vid[i]];
    pos.setXYZ(i, p[0], p[1], p[2]);
  }
  morphs.forEach((m, mi) => {
    const f = fields[mi + 1];
    for (let i = 0; i < count; i++) {
      const d = f[vid[i]];
      m.setXYZ(i, d[0], d[1], d[2]);
    }
    m.needsUpdate = true;
  });
  pos.needsUpdate = true;

  // 跨焊接缝的平均法线: 折面与_mesh 内缝一起抹平
  geo.computeVertexNormals();
  const nrm = geo.attributes.normal;
  const acc = Array.from({ length: U }, () => [0, 0, 0]);
  for (let i = 0; i < count; i++) {
    const a = acc[vid[i]];
    a[0] += nrm.getX(i); a[1] += nrm.getY(i); a[2] += nrm.getZ(i);
  }
  for (let i = 0; i < U; i++) {
    const a = acc[i];
    const l = Math.hypot(a[0], a[1], a[2]) || 1;
    a[0] /= l; a[1] /= l; a[2] /= l;
  }
  for (let i = 0; i < count; i++) {
    const a = acc[vid[i]];
    nrm.setXYZ(i, a[0], a[1], a[2]);
  }
  nrm.needsUpdate = true;
  geo.computeBoundingSphere();
  return geo;
}
