/**
 * 通用 GLB 生成器 (Node 侧, 零外部依赖 besides three)
 *
 * 读取项目根目录 model-spec.json -> three.js 几何 -> GLTFExporter -> public/models/*.glb
 * 与 blender/build.py (bpy) 是同一份 spec 的两种实现:
 *   - 装了 Blender: blender -b -P blender/build.py   (正式建模链路)
 *   - 未装 Blender: npm run models                    (等效兜底, 几何一致)
 *
 * 本机未安装 Blender, 交付的 GLB 由本脚本生成; spec 保持单一事实源。
 *
 * 支持的 part 类型
 *   基础: box / torus / cylinder / prism / sphere / octahedron / polyline
 *   手稿构造扩展 (与 bpy 端逐顶点对应, 保证双轨几何一致):
 *     frame       矩形中空方框 (4 根梁), 参数 size[w,h] thickness depth
 *     blade       削尖方柱 (方柱身 + 四棱锥尖), 参数 size[w,d] height tip tipOffset
 *     extrude     2D 轮廓沿 Z 拉伸成封闭体块, 参数 shape[[x,y]..] depth
 *     polyhedron  自定义顶点/面, 参数 vertices[[x,y,z]..] faces[[i,j,k..]..]
 *     curve       平滑曲线管道 (Catmull-Rom 采样成折线), 参数 points radius perSeg
 *     plane       XY 平面 (法线 +Z), 参数 size[w,h]
 *
 *   约定: 所有 part 必须给 pos; curve/polyline 的 points 为绝对世界坐标, pos 恒为 [0,0,0]。
 *   所有 part 支持 rot / scale。自定义几何一律带 uv, 供 main.js 的程序化法线/粗糙度贴图使用。
 */
import * as THREE from 'three';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

// GLTFExporter 的 binary 模式在 Node 下缺 FileReader, 补最小实现
globalThis.FileReader = class FileReader {
  readAsArrayBuffer(blob) {
    blob.arrayBuffer().then((buf) => {
      this.result = buf;
      if (this.onloadend) this.onloadend({ target: this });
    });
  }
  readAsDataURL(blob) {
    blob.arrayBuffer().then((buf) => {
      this.result = 'data:' + (blob.type || 'application/octet-stream') + ';base64,' +
        Buffer.from(buf).toString('base64');
      if (this.onloadend) this.onloadend({ target: this });
    });
  }
};

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const spec = JSON.parse(readFileSync(join(ROOT, 'model-spec.json'), 'utf8'));
const OUT_DIR = join(ROOT, 'public', 'models');
mkdirSync(OUT_DIR, { recursive: true });

const col = (arr) => new THREE.Color().setRGB(arr[0], arr[1], arr[2], THREE.LinearSRGBColorSpace);

function materialFor(name) {
  const def = (spec.materials && spec.materials[name]) || { color: [0.6, 0.65, 0.7], roughness: 0.75, metallic: 0.05 };
  const opts = {
    color: col(def.color),
    roughness: def.roughness ?? 0.75,
    metalness: def.metallic ?? 0.05,
  };
  let mat;
  if (def.transmission) {
    mat = new THREE.MeshPhysicalMaterial({
      ...opts,
      transmission: def.transmission,
      thickness: def.thickness ?? 1.0,
      ior: def.ior ?? 1.45,
    });
  } else {
    mat = new THREE.MeshStandardMaterial(opts);
  }
  if (def.emissive) {
    mat.emissive = col(def.emissive);
    mat.emissiveIntensity = def.emissiveIntensity ?? 0.8;
  }
  if (def.opacity !== undefined && def.opacity < 1) {
    mat.transparent = true;
    mat.opacity = def.opacity;
    mat.depthWrite = def.depthWrite ?? false;
  }
  if (def.doubleSided) mat.side = THREE.DoubleSide;
  mat.name = name;
  return mat;
}

// ------------------------------------------------------------
// 网格工具: 顶点/面 -> 非索引 BufferGeometry (硬边平面法线, 建筑感)
// 与 blender/build.py 的 mesh_from_pydata 使用完全相同的顶点与面绕序。
// ------------------------------------------------------------
function meshGeometry(verts, faces) {
  const p = [], uvv = [];
  for (const f of faces) {
    for (let i = 1; i < f.length - 1; i++) {
      for (const idx of [f[0], f[i], f[i + 1]]) {
        const v = verts[idx];
        p.push(v[0], v[1], v[2]);
        uvv.push(v[0] * 0.12 + v[2] * 0.05, v[1] * 0.12 + v[2] * 0.03);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvv, 2));
  g.computeVertexNormals();
  return g;
}

// 轴对齐盒: 返回 {v, f} (局部坐标, 中心在 cx/cy/cz), 面绕序保证外法线
function boxVF(cx, cy, cz, sx, sy, sz) {
  const x0 = cx - sx / 2, x1 = cx + sx / 2;
  const y0 = cy - sy / 2, y1 = cy + sy / 2;
  const z0 = cz - sz / 2, z1 = cz + sz / 2;
  const v = [
    [x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1],
    [x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1],
  ];
  const f = [
    [0, 1, 2, 3],   // -Y
    [4, 7, 6, 5],   // +Y
    [0, 4, 5, 1],   // -Z
    [3, 2, 6, 7],   // +Z
    [0, 3, 7, 4],   // -X
    [1, 5, 6, 2],   // +X
  ];
  return { v, f };
}

function appendVF(dst, src) {
  const base = dst.v.length;
  for (const p of src.v) dst.v.push(p);
  for (const f of src.f) dst.f.push(f.map((i) => i + base));
}

// frame: 矩形中空方框 (XY 平面), 4 根梁
function frameVF(w, h, t, d) {
  const acc = { v: [], f: [] };
  appendVF(acc, boxVF(0, h / 2 - t / 2, 0, w, t, d));              // 上梁
  appendVF(acc, boxVF(0, -h / 2 + t / 2, 0, w, t, d));             // 下梁
  appendVF(acc, boxVF(-w / 2 + t / 2, 0, 0, t, h - 2 * t, d));     // 左梁
  appendVF(acc, boxVF(w / 2 - t / 2, 0, 0, t, h - 2 * t, d));      // 右梁
  return acc;
}

// blade: 削尖方柱, 沿 +Y, 尖端在顶端; tipOffset 让尖端偏移形成斜切
function bladeVF(w, d, height, tip, tipOffset = [0, 0]) {
  const y0 = -height / 2, ys = height / 2 - tip, yt = height / 2;
  const v = [
    [-w / 2, y0, -d / 2], [w / 2, y0, -d / 2], [w / 2, y0, d / 2], [-w / 2, y0, d / 2],
    [-w / 2, ys, -d / 2], [w / 2, ys, -d / 2], [w / 2, ys, d / 2], [-w / 2, ys, d / 2],
    [tipOffset[0], yt, tipOffset[1]],
  ];
  const f = [
    [0, 1, 2, 3],   // 底
    [0, 4, 5, 1],   // -Z
    [3, 2, 6, 7],   // +Z
    [0, 3, 7, 4],   // -X
    [1, 5, 6, 2],   // +X
    [5, 4, 8],      // -Z 尖面
    [7, 6, 8],      // +Z 尖面
    [4, 7, 8],      // -X 尖面
    [6, 5, 8],      // +X 尖面
  ];
  return { v, f };
}

// extrude: 2D 轮廓 (逆时针) 沿 Z 拉伸, 生成封闭体块
function extrudeVF(shape, depth) {
  const n = shape.length, hz = depth / 2;
  const v = [];
  for (const [x, y] of shape) v.push([x, y, hz]);
  for (const [x, y] of shape) v.push([x, y, -hz]);
  const front = [], back = [];
  for (let i = 0; i < n; i++) front.push(i);
  for (let i = n - 1; i >= 0; i--) back.push(n + i);
  const f = [front, back];
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    f.push([i, n + i, n + j, j]);
  }
  return { v, f };
}

function planeVF(w, h) {
  return {
    v: [[-w / 2, -h / 2, 0], [w / 2, -h / 2, 0], [w / 2, h / 2, 0], [-w / 2, h / 2, 0]],
    f: [[0, 1, 2, 3]],
  };
}

// 均匀 Catmull-Rom (tension 0.5), 端点复制; 与 bpy 端公式一致
function catmullRomPoints(ctrl, perSeg = 8) {
  const n = ctrl.length, out = [];
  const P = (i) => ctrl[Math.max(0, Math.min(n - 1, i))];
  for (let i = 0; i < n - 1; i++) {
    const p0 = P(i - 1), p1 = P(i), p2 = P(i + 1), p3 = P(i + 2);
    for (let s = 0; s < perSeg; s++) {
      const t = s / perSeg, t2 = t * t, t3 = t2 * t;
      out.push([0, 1, 2].map((k) => 0.5 * (
        2 * p1[k] +
        (-p0[k] + p2[k]) * t +
        (2 * p0[k] - 5 * p1[k] + 4 * p2[k] - p3[k]) * t2 +
        (-p0[k] + 3 * p1[k] - 3 * p2[k] + p3[k]) * t3
      )));
    }
  }
  out.push(ctrl[n - 1].slice());
  return out;
}

// 折线硬拐角曲线 (激光 / 血管采样后的折线)
class PolylineCurve extends THREE.Curve {
  constructor(points) {
    super();
    this.pts = points.map((p) => new THREE.Vector3(p[0], p[1], p[2]));
  }
  getPoint(t, target = new THREE.Vector3()) {
    const n = this.pts.length - 1;
    const f = t * n;
    const i = Math.min(Math.floor(f), n - 1);
    return target.copy(this.pts[i]).lerp(this.pts[i + 1], Math.min(f - i, 1));
  }
}

function geometryFor(part) {
  switch (part.type) {
    case 'box': {
      const s = part.size;
      const seg = part.seg || [1, 1, 1];
      return new THREE.BoxGeometry(s[0], s[1], s[2], seg[0], seg[1], seg[2]);
    }
    case 'torus':
      return new THREE.TorusGeometry(
        part.radius, part.tube,
        part.radialSegments || 16, part.tubularSegments || 160
      );
    case 'cylinder':
      return new THREE.CylinderGeometry(
        part.radiusTop ?? part.radius, part.radiusBottom ?? part.radius,
        part.height, part.segments || 24
      );
    case 'prism':
      return new THREE.CylinderGeometry(part.radius, part.radius, part.height, part.sides || 6);
    case 'sphere':
      return new THREE.SphereGeometry(part.radius, part.widthSegments || 32, part.heightSegments || 24);
    case 'octahedron':
      return new THREE.OctahedronGeometry(part.radius, part.detail || 0);
    case 'polyline':
      return new THREE.TubeGeometry(
        new PolylineCurve(part.points),
        Math.max(8, (part.points.length - 1) * 8),
        part.radius || 0.12, part.radialSegments || 8, false
      );
    case 'curve': {
      const pts = catmullRomPoints(part.points, part.perSeg || 8);
      return new THREE.TubeGeometry(
        new PolylineCurve(pts), pts.length - 1,
        part.radius || 0.14, part.radialSegments || 8, false
      );
    }
    case 'frame': {
      const [w, h] = part.size;
      const g = frameVF(w, h, part.thickness ?? 1.2, part.depth ?? 1.2);
      return meshGeometry(g.v, g.f);
    }
    case 'blade': {
      const [w, d] = part.size;
      const g = bladeVF(w, d, part.height, part.tip ?? part.height * 0.14, part.tipOffset || [0, 0]);
      return meshGeometry(g.v, g.f);
    }
    case 'extrude': {
      const g = extrudeVF(part.shape, part.depth);
      return meshGeometry(g.v, g.f);
    }
    case 'polyhedron':
      return meshGeometry(part.vertices, part.faces);
    case 'plane': {
      const g = planeVF(part.size[0], part.size[1]);
      const geo = meshGeometry(g.v, g.f);
      // plane 专用于贴花/人影纹理: 覆盖为标准 0..1 UV
      const pos = geo.attributes.position;
      const uv = new Float32Array(pos.count * 2);
      for (let i = 0; i < pos.count; i++) {
        uv[i * 2]     = pos.getX(i) / part.size[0] + 0.5;
        uv[i * 2 + 1] = pos.getY(i) / part.size[1] + 0.5;
      }
      geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
      return geo;
    }
    default:
      throw new Error('unknown part type: ' + part.type);
  }
}

function exportGLB(scene, filepath) {
  return new Promise((resolve, reject) => {
    const exporter = new GLTFExporter();
    exporter.parse(
      scene,
      (result) => {
        const buf = Buffer.from(result);
        writeFileSync(filepath, buf);
        console.log('  -> ' + filepath.replace(ROOT + '\\', '') + '  ' + buf.byteLength + ' bytes');
        resolve();
      },
      (err) => reject(err),
      { binary: true, onlyVisible: true }
    );
  });
}

for (const model of spec.models) {
  const scene = new THREE.Scene();
  scene.name = model.file.replace('.glb', '');
  for (const part of model.parts) {
    const mesh = new THREE.Mesh(geometryFor(part), materialFor(part.material || 'concrete'));
    mesh.name = part.name;
    mesh.position.set(part.pos[0], part.pos[1], part.pos[2]);
    if (part.rot) mesh.rotation.set(part.rot[0], part.rot[1], part.rot[2]);
    if (part.scale) mesh.scale.set(part.scale[0], part.scale[1], part.scale[2]);
    scene.add(mesh);
  }
  console.log('[' + spec.project + '] ' + model.file + ' (' + model.parts.length + ' parts)');
  await exportGLB(scene, join(OUT_DIR, model.file));
}
console.log('done. spec=' + spec.project);
