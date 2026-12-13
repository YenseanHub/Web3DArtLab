import * as THREE from 'three';
import spec from '../../model-spec.json';

/**
 * 《镜面三·折射》主题特效层 —— 六种关系毛线版
 *
 * 混凝土框架里每个构件 = 一个人。毛线 = 联系, 共六种:
 *   bundle  多股联系: 两构件之间并排多根线 (关系厚)
 *   fragile 脆弱一线: 单根极细、发暗的线
 *   curved  弯曲牵连: 明显下垂带弧度的线 (毛线自重 sag)
 *   lost    失联:     物理反射后飞出结构, 尾段渐隐进黑暗
 *   multi   多向联系: 一个枢纽构件同时牵出多根线到不同构件
 *   fraying 将断未断: 中段颈缩变细 + 散出碎纤维, 快要断的样子
 *
 * 线体为毛线质感: 3 股纤维螺旋加捻 (平行传输标架), 羊毛 sheen 哑光 PBR,
 * 外裹程序化绒毛壳。失联一路仍用 Raycaster 对真实梁柱做镜面反射。
 * 交互: 悬停构件显示编号; 点击构件高亮与它有关的线, 右下角列出关系。
 * 接口: { hidden: Object3D[], onModel(name, group), update(t, dt) -> pulse }
 */
export function createMotif(scene, ctx) {
  const { renderer, camera, theme, concreteMaps } = ctx;
  const T = theme.threads;
  const group = new THREE.Group();
  group.name = 'RelationThreads';
  scene.add(group);

  const FLOOR_Y = -2.95;                 // 底部削尖长腿的落点
  const MAX_THREADS = 48;

  // ---------- 哑光混凝土地面 ----------
  const floorNormal = concreteMaps.normalMap.clone();
  const floorRough = concreteMaps.roughnessMap.clone();
  for (const t of [floorNormal, floorRough]) { t.repeat.set(30, 30); t.needsUpdate = true; }
  const floor = new THREE.Mesh(
    new THREE.CircleGeometry(180, 72),
    new THREE.MeshStandardMaterial({
      color: 0x17181a, roughness: 0.95, metalness: 0.0,
      normalMap: floorNormal, normalScale: new THREE.Vector2(0.25, 0.25),
      roughnessMap: floorRough,
    })
  );
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = FLOOR_Y;
  floor.receiveShadow = true;
  floor.name = 'ConcreteFloor';
  scene.add(floor);

  // ---------- 确定性伪随机 ----------
  function mulberry32(a) {
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  const rng = mulberry32(T.seed);
  function hash1(x) {
    const s = Math.sin(x * 127.1) * 43758.5453;
    return s - Math.floor(s);
  }

  // ---------- 构件 = 人 ----------
  const members = [];
  const memberMeshes = [];
  let sourceIdx = -1;
  let sourcePos = new THREE.Vector3(0, 3.4, 8.95);

  const rayModel = spec.models.find((m) => m.file.indexOf('rays') >= 0);
  const sourcePart = rayModel && rayModel.parts.find((p) => p.type === 'sphere');
  if (sourcePart) sourcePos = new THREE.Vector3(...sourcePart.pos);

  function labelFor(name) {
    if (name.startsWith('cell_f')) return '前框';
    if (name.startsWith('cell_b')) return '后框';
    if (name.startsWith('post')) return '柱';
    if (name.startsWith('col')) return '柱';
    if (name.startsWith('beam')) return '梁';
    if (name.startsWith('brace')) return '斜撑';
    if (name.startsWith('stub')) return '短梁';
    if (name.startsWith('leg')) return '腿';
    if (name.startsWith('source_box')) return '源 · 自己';
    return '构件';
  }
  const byName = (n) => members.find((m) => m.name === n);
  const centerOf = (m) => new THREE.Box3().setFromObject(m.mesh).getCenter(new THREE.Vector3());

  // 构件表面朝向某点的出线点 (盒体沿方向的外表面)
  function surfacePoint(m, toward) {
    const box = new THREE.Box3().setFromObject(m.mesh);
    const c = box.getCenter(new THREE.Vector3());
    const h = box.getSize(new THREE.Vector3()).multiplyScalar(0.5);
    const d = toward.clone().sub(c);
    if (d.lengthSq() < 1e-8) d.set(0, 0, 1);
    d.normalize();
    let t = Infinity;
    for (const k of ['x', 'y', 'z']) {
      if (Math.abs(d[k]) > 1e-6) t = Math.min(t, h[k] / Math.abs(d[k]));
    }
    return c.addScaledVector(d, t * 0.98);
  }

  // ---------- 物理反射追踪 (失联一路保留) ----------
  const rc = new THREE.Raycaster();
  rc.far = 160;
  const _n = new THREE.Vector3();
  function trace(origin, direction, maxBounces) {
    const pts = [origin.clone()];
    const hits = [];
    let pos = origin.clone();
    let dir = direction.clone().normalize();
    let escaped = false;
    for (let b = 0; b < maxBounces; b++) {
      rc.set(pos, dir);
      const hit = rc.intersectObjects(memberMeshes, false)[0];
      if (!hit) {
        let len = T.escapeLen;
        if (dir.y < -1e-4) len = Math.min(len, Math.max(8, (FLOOR_Y + 0.06 - pos.y) / dir.y));
        pts.push(pos.clone().addScaledVector(dir, len));
        escaped = true;
        break;
      }
      pts.push(hit.point.clone());
      _n.copy(hit.face.normal).transformDirection(hit.object.matrixWorld);
      hits.push({ idx: hit.object.userData.member.idx, point: hit.point.clone() });
      dir = dir.clone().addScaledVector(_n, -2 * dir.dot(_n)).normalize();
      pos = hit.point.clone().addScaledVector(dir, 0.02).addScaledVector(_n, 0.004);
    }
    return { pts, hits, escaped };
  }

  // ---------- 折线曲线 / 弧长工具 / 平行传输标架 ----------
  class PolylineCurve extends THREE.Curve {
    constructor(points) { super(); this.pts = points; }
    getPoint(t, target = new THREE.Vector3()) {
      const n = this.pts.length - 1;
      const f = t * n;
      const i = Math.min(Math.floor(f), n - 1);
      return target.copy(this.pts[i]).lerp(this.pts[i + 1], Math.min(f - i, 1));
    }
  }

  function arcTools(pts) {
    const lens = [];
    const cum = [0];
    for (let i = 0; i < pts.length - 1; i++) {
      lens.push(Math.max(0.001, pts[i].distanceTo(pts[i + 1])));
      cum.push(cum[i] + lens[i]);
    }
    const total = cum[cum.length - 1] || 1;
    const fracAt = (t) => {
      const n = pts.length - 1;
      const f = Math.min(Math.max(t, 0), 1) * n;
      const i = Math.min(Math.floor(f), n - 1);
      return (cum[i] + (f - i) * lens[i]) / total;
    };
    return { lens, cum, total, fracAt };
  }

  function frameSamples(pts, step) {
    const out = [];
    const n = new THREE.Vector3(0, 1, 0);
    let prevDir = null;
    let arc = 0;
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i], b = pts[i + 1];
      const dir = b.clone().sub(a);
      const len = Math.max(1e-4, dir.length());
      dir.normalize();
      if (prevDir) {
        n.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(prevDir, dir));
      } else if (Math.abs(dir.dot(n)) > 0.9) {
        n.set(1, 0, 0);
      }
      n.addScaledVector(dir, -n.dot(dir)).normalize();
      const bvec = new THREE.Vector3().crossVectors(dir, n).normalize();
      const count = Math.max(2, Math.round(len / step));
      for (let j = 0; j < count; j++) {
        const t = j / count;
        out.push({ p: a.clone().lerp(b, t), n: n.clone(), b: bvec.clone(), arc: arc + len * t });
      }
      arc += len;
      prevDir = dir;
    }
    out.push({
      p: pts[pts.length - 1].clone(), n: n.clone(),
      b: new THREE.Vector3().crossVectors(prevDir, n).normalize(), arc,
    });
    return out;
  }

  // 两构件之间一根带自重下垂 / 侧弯的毛线中心线
  function strandPts(a, b, sag, bow, spread, dy = 0) {
    const ca = centerOf(a), cb = centerOf(b);
    const A = surfacePoint(a, cb), B = surfacePoint(b, ca);
    A.y += dy; B.y += dy;
    const dir = B.clone().sub(A).normalize();
    const u = new THREE.Vector3().crossVectors(dir, new THREE.Vector3(0, 1, 0));
    if (u.lengthSq() < 1e-6) u.set(1, 0, 0);
    u.normalize();
    const v = new THREE.Vector3().crossVectors(dir, u).normalize();
    const ja = (rng() - 0.5) * spread, jb = (rng() - 0.5) * spread;
    const ka = (rng() - 0.5) * spread, kb = (rng() - 0.5) * spread;
    A.addScaledVector(u, ja).addScaledVector(v, ka);
    B.addScaledVector(u, jb).addScaledVector(v, kb);
    const pts = [];
    const N = 26;
    for (let i = 0; i <= N; i++) {
      const t = i / N;
      const p = A.clone().lerp(B, t);
      p.y -= sag * 4 * t * (1 - t);
      p.addScaledVector(u, bow * Math.sin(Math.PI * t));
      pts.push(p);
    }
    return pts;
  }

  // ---------- 毛线渲染 ----------
  const threads = [];
  const stories = [];
  const glowTex = makeGlowTexture();
  const hitSprites = [];

  function buildThread(pts, type, opts = {}) {
    const cfg = T.types[type];
    const rs = opts.radiusScale ?? 1;
    const { lens, cum, total, fracAt } = arcTools(pts);
    const fadeFrom = opts.fadeFrom ?? 1;
    const fade = (frac) => {
      if (frac <= fadeFrom) return 1;
      return Math.pow(Math.max(0, 1 - (frac - fadeFrom) / Math.max(1e-4, 1 - fadeFrom)), 1.7);
    };

    // 线芯: 3 股纤维螺旋加捻
    const mats = [];
    const samples = frameSamples(pts, 0.12);
    const PLIES = 3, TURNS = 1.5, OFF = 0.062 * rs, PLY_R = 0.040 * rs;
    const base = new THREE.Color(cfg.yarnColor);
    for (let k = 0; k < PLIES; k++) {
      const phase = (k * Math.PI * 2) / PLIES;
      const helix = samples.map((s) => {
        const a = phase + s.arc * TURNS * Math.PI * 2;
        return s.p.clone().addScaledVector(s.n, Math.cos(a) * OFF).addScaledVector(s.b, Math.sin(a) * OFF);
      });
      const segs = helix.length - 1;
      const geo = new THREE.TubeGeometry(new PolylineCurve(helix), segs, PLY_R, 5, false);
      const ring = 6;
      const colors = new Float32Array(geo.attributes.position.count * 4);
      for (let i = 0; i <= segs; i++) {
        const alpha = fade(fracAt(i / segs));
        const jitter = 0.86 + 0.28 * hash1(i * 0.37 + k * 9.1);
        for (let j = 0; j < ring; j++) {
          const p = (i * ring + j) * 4;
          colors[p] = base.r * jitter;
          colors[p + 1] = base.g * jitter;
          colors[p + 2] = base.b * jitter;
          colors[p + 3] = alpha;
        }
      }
      geo.setAttribute('color', new THREE.BufferAttribute(colors, 4));
      const mat = new THREE.MeshPhysicalMaterial({
        color: 0xffffff, vertexColors: true, transparent: true,
        roughness: 0.92, metalness: 0.0,
        sheen: 1.0, sheenRoughness: 0.55, sheenColor: new THREE.Color(0xff7a55),
        emissive: base.clone().multiplyScalar(0.16),
        envMapIntensity: 0.5,
      });
      mat.userData.baseOpacity = 1;
      const mesh = new THREE.Mesh(geo, mat);
      mesh.renderOrder = 11;
      group.add(mesh);
      mats.push(mat);
    }

    // 绒毛外壳
    const segs = Math.max(8, (pts.length - 1) * 4);
    const shellGeo = new THREE.TubeGeometry(new PolylineCurve(pts), segs, 0.16 * rs, 8, false);
    const ring = 9;
    const arcAttr = new Float32Array(shellGeo.attributes.position.count);
    for (let i = 0; i <= segs; i++) {
      const f = fracAt(i / segs);
      for (let j = 0; j < ring; j++) arcAttr[i * ring + j] = f;
    }
    shellGeo.setAttribute('aArc', new THREE.BufferAttribute(arcAttr, 1));
    const fuzzMat = new THREE.ShaderMaterial({
      uniforms: {
        uColor: { value: base.clone().multiplyScalar(1.9) },
        uOpacity: { value: 0.5 },
        uFadeStart: { value: fadeFrom },
        uLost: { value: fadeFrom < 1 ? 1 : 0 },
        uTotal: { value: total },
      },
      transparent: true, depthWrite: false, side: THREE.FrontSide,
      vertexShader: /* glsl */`
        attribute float aArc;
        varying float vArc;
        varying vec2 vUv;
        varying vec3 vN;
        varying vec3 vV;
        void main() {
          vArc = aArc; vUv = uv;
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vN = normalize(mat3(modelMatrix) * normal);
          vV = cameraPosition - wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: /* glsl */`
        uniform vec3 uColor;
        uniform float uOpacity, uFadeStart, uLost, uTotal;
        varying float vArc;
        varying vec2 vUv;
        varying vec3 vN;
        varying vec3 vV;
        float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float noise(vec2 p) {
          vec2 i = floor(p), f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x),
                     mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
        }
        void main() {
          float fade = 1.0;
          if (uLost > 0.5 && vArc > uFadeStart) {
            fade = pow(clamp(1.0 - (vArc - uFadeStart) / max(1e-4, 1.0 - uFadeStart), 0.0, 1.0), 1.7);
          }
          float lon = vArc * uTotal;
          float fibers = noise(vec2(lon * 14.0, vUv.y * 5.0)) * 0.65
                       + noise(vec2(lon * 47.0, vUv.y * 11.0)) * 0.35;
          fibers = smoothstep(0.32, 0.80, fibers);
          float rim = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), 1.5);
          float a = uOpacity * fibers * (0.16 + 0.84 * rim) * fade;
          if (a < 0.004) discard;
          gl_FragColor = vec4(uColor, a);
        }
      `,
    });
    const shell = new THREE.Mesh(shellGeo, fuzzMat);
    shell.renderOrder = 12;
    group.add(shell);
    fuzzMat.userData.baseOpacity = 0.5;
    mats.push(fuzzMat);

    const thread = {
      type, story: opts.story || '',
      members: new Set(opts.members || []),
      mats, pts, lens, cum, total, fade, targetOpacity: 1,
    };
    threads.push(thread);

    // 线系在构件上的端点微光
    if (opts.endGlows) {
      for (const p of [pts[0], pts[pts.length - 1]]) {
        const sm = new THREE.SpriteMaterial({
          map: glowTex, color: 0xff5030,
          transparent: true, blending: THREE.AdditiveBlending,
          depthWrite: false, opacity: 0.16,
        });
        const s = new THREE.Sprite(sm);
        s.position.copy(p);
        s.scale.set(0.9, 0.9, 1);
        s.renderOrder = 15;
        group.add(s);
        hitSprites.push({ m: sm, phase: rng() * 6 });
      }
    }
    return thread;
  }

  // ---------- 六种关系的编排 ----------
  function story(type, aName, bName, build) {
    const a = byName(aName), b = byName(bName);
    if (!a || !b) return;
    const key = type + ':' + aName + ':' + bName;
    const mem = build(a, b, key) || [a.idx, b.idx];
    stories.push({ type, key, members: mem });
  }

  function buildThreads() {
    // 1. 多股联系: 右中格口横排 6 根
    story('bundle', 'post_C_f', 'post_R_f', (a, b, key) => {
      for (let i = 0; i < 6; i++) {
        const pts = strandPts(a, b, 0.10 + rng() * 0.14, 0, 0.9);
        buildThread(pts, 'bundle', {
          radiusScale: 0.7, members: [a.idx, b.idx], story: key, endGlows: i === 0,
        });
      }
    });

    // 2. 脆弱一线: 极细发暗
    story('fragile', 'col_w1', 'post_L_f', (a, b, key) => {
      buildThread(strandPts(a, b, 0.22, 0, 0.05), 'fragile', {
        radiusScale: 0.35, members: [a.idx, b.idx], story: key, endGlows: true,
      });
    });

    // 3. 弯曲牵连: 左中格口一条大下垂的弧
    story('curved', 'post_L_f', 'post_C_f', (a, b, key) => {
      buildThread(strandPts(a, b, 2.0, 0.3, 0.1, -1.5), 'curved', {
        radiusScale: 1.0, members: [a.idx, b.idx], story: key, endGlows: true,
      });
    });

    // 4. 失联: 物理反射后飞出, 尾段渐隐
    story('lost', 'col_e1', 'post_R_f', (a, b, key) => {
      const o = surfacePoint(a, new THREE.Vector3(30, 20, 26));
      const r = trace(o, new THREE.Vector3(0.8, 0.25, 0.55), 4);
      const at = arcTools(r.pts);
      const fadeFrom = r.hits.length ? at.cum[r.hits.length] / at.total : 0.12;
      const mem = [a.idx, ...r.hits.map((h) => h.idx)];
      buildThread(r.pts, 'lost', {
        radiusScale: 0.9, members: mem, story: key, fadeFrom, endGlows: true,
      });
      return mem;
    });

    // 5. 将断未断: 中段颈缩 + 散纤维
    story('fraying', 'beam_top', 'post_tilt', (a, b, key) => {
      const full = strandPts(a, b, 0.18, 0, 0.05);
      const i0 = Math.floor(full.length * 0.38);
      const i1 = Math.ceil(full.length * 0.62);
      const mem = [a.idx, b.idx];
      buildThread(full.slice(0, i0 + 1), 'fraying', { radiusScale: 0.95, members: mem, story: key, endGlows: true });
      const neck = buildThread(full.slice(i0, i1 + 1), 'fraying', { radiusScale: 0.2, members: mem, story: key });
      buildThread(full.slice(i1), 'fraying', { radiusScale: 0.95, members: mem, story: key });
      const mid = full[(i0 + i1) >> 1];
      const lineMat = new THREE.LineBasicMaterial({ color: 0x8e2418, transparent: true, opacity: 0.55 });
      lineMat.userData.baseOpacity = 0.55;
      const pos = [];
      for (let i = 0; i < 7; i++) {
        const d = new THREE.Vector3(rng() - 0.5, rng() - 0.5, rng() - 0.5).normalize().multiplyScalar(0.25 + rng() * 0.3);
        pos.push(mid.x, mid.y, mid.z, mid.x + d.x, mid.y + d.y, mid.z + d.z);
      }
      const lg = new THREE.BufferGeometry();
      lg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      group.add(new THREE.LineSegments(lg, lineMat));
      neck.mats.push(lineMat);
    });

    // 6. 多向联系: 中柱枢纽牵出 4 根
    const hub = 'post_C_f';
    const spokes = [['cell_b_a', 0.3, 0.75], ['cell_b_d', 0.8, 0.7], ['cell_b_f', 0.2, 0.75], ['col_n1', 1.1, 0.7]];
    for (const [partner, sag, rs] of spokes) {
      story('multi', hub, partner, (a, b, key) => {
        buildThread(strandPts(a, b, sag, 0.2, 0.08), 'multi', {
          radiusScale: rs, members: [a.idx, b.idx], story: key, endGlows: true,
        });
      });
    }

    buildParticles();

    if (window.__diag) {
      const counts = {};
      for (const th of threads) counts[th.type] = (counts[th.type] || 0) + 1;
      window.__diag.threads = counts;
      window.__diag.stories = stories.map((s) => s.key);
    }
  }

  // ---------- 沿线流动的光点 (信息的传递) ----------
  let particleMat = null;
  function buildParticles() {
    const aStart = [], aEnd = [], aOffset = [], aSpeed = [], aSeed = [];
    const aColor = [], aFade0 = [], aFade1 = [], aThread = [];
    threads.forEach((th, ti) => {
      const cfg = T.types[th.type];
      for (let i = 0; i < th.lens.length; i++) {
        const len = th.lens[i];
        const count = Math.max(2, Math.round(len * 1.1));
        const f0 = th.fade(th.cum[i] / th.total);
        const f1 = th.fade(th.cum[i + 1] / th.total);
        for (let j = 0; j < count; j++) {
          aStart.push(th.pts[i].x, th.pts[i].y, th.pts[i].z);
          aEnd.push(th.pts[i + 1].x, th.pts[i + 1].y, th.pts[i + 1].z);
          aOffset.push((j + rng() * 0.5) / count);
          aSpeed.push((cfg.speed / len) * (0.9 + rng() * 0.2));
          aSeed.push(rng() * 100);
          aColor.push(cfg.color[0] * 0.5, cfg.color[1] * 0.5, cfg.color[2] * 0.5);
          aFade0.push(f0); aFade1.push(f1);
          aThread.push(ti);
        }
      }
    });
    const N = aOffset.length;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 3), 3));
    geo.setAttribute('aStart', new THREE.BufferAttribute(new Float32Array(aStart), 3));
    geo.setAttribute('aEnd', new THREE.BufferAttribute(new Float32Array(aEnd), 3));
    geo.setAttribute('aOffset', new THREE.BufferAttribute(new Float32Array(aOffset), 1));
    geo.setAttribute('aSpeed', new THREE.BufferAttribute(new Float32Array(aSpeed), 1));
    geo.setAttribute('aSeed', new THREE.BufferAttribute(new Float32Array(aSeed), 1));
    geo.setAttribute('aColor', new THREE.BufferAttribute(new Float32Array(aColor), 3));
    geo.setAttribute('aFade0', new THREE.BufferAttribute(new Float32Array(aFade0), 1));
    geo.setAttribute('aFade1', new THREE.BufferAttribute(new Float32Array(aFade1), 1));
    geo.setAttribute('aThread', new THREE.BufferAttribute(new Float32Array(aThread), 1));

    particleMat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 }, uPulse: { value: 0 },
        uDim: { value: new Array(MAX_THREADS).fill(1) },
      },
      transparent: true, depthWrite: false, depthTest: true,
      blending: THREE.AdditiveBlending,
      vertexShader: /* glsl */`
        attribute vec3 aStart;
        attribute vec3 aEnd;
        attribute float aOffset;
        attribute float aSpeed;
        attribute float aSeed;
        attribute vec3 aColor;
        attribute float aFade0;
        attribute float aFade1;
        attribute float aThread;
        uniform float uTime;
        uniform float uPulse;
        uniform float uDim[${MAX_THREADS}];
        varying float vFade;
        varying vec3 vColor;
        void main() {
          float t = fract(aOffset + uTime * aSpeed);
          vec3 p = mix(aStart, aEnd, t);
          p += vec3(sin(uTime * 2.4 + aSeed), cos(uTime * 1.8 + aSeed * 1.4),
                    sin(uTime * 1.5 + aSeed * 2.0)) * 0.045;
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_Position = projectionMatrix * mv;
          float along = sin(t * 3.14159265);
          float beat = 0.78 + 0.5 * uPulse;
          gl_PointSize = min((1.4 + 2.2 * along) * beat * (300.0 / max(-mv.z, 1.0)), 10.0);
          vFade = along * beat * mix(aFade0, aFade1, t) * uDim[int(aThread + 0.5)];
          vColor = aColor;
        }
      `,
      fragmentShader: /* glsl */`
        varying float vFade;
        varying vec3 vColor;
        void main() {
          vec2 c = gl_PointCoord - 0.5;
          float d = length(c);
          float core = 1.0 - smoothstep(0.0, 0.16, d);
          float halo = 1.0 - smoothstep(0.10, 0.50, d);
          float alpha = (core * 0.9 + halo * 0.22) * vFade;
          if (alpha < 0.003) discard;
          gl_FragColor = vec4(vColor, alpha);
        }
      `,
    });
    const points = new THREE.Points(geo, particleMat);
    points.frustumCulled = false;
    points.renderOrder = 20;
    group.add(points);
  }

  // ---------- 源点光晕 ----------
  const glowMat = new THREE.SpriteMaterial({
    map: glowTex, color: 0xff3a1a,
    transparent: true, blending: THREE.AdditiveBlending,
    depthWrite: false, opacity: 0.62,
  });
  const glow = new THREE.Sprite(glowMat);
  glow.position.copy(sourcePos);
  glow.scale.set(6, 6, 1);
  glow.renderOrder = 16;
  group.add(glow);

  // ---------- 交互 ----------
  const tooltip = document.getElementById('tooltip');
  const info = document.getElementById('info');
  const pointer = new THREE.Vector2();
  const pickRc = new THREE.Raycaster();
  let hovered = null;
  let selected = null;
  let downPos = null;

  function setEmissive(m, hex) {
    if (m && m.mesh.material.emissive) m.mesh.material.emissive.setHex(hex);
  }
  function refreshHighlight() {
    for (const m of members) setEmissive(m, 0x000000);
    if (selected) setEmissive(selected, 0x3a150a);
    if (hovered && hovered !== selected) setEmissive(hovered, 0x24100a);
  }
  function refreshSelection() {
    for (const th of threads) {
      th.targetOpacity = !selected ? 1 : (th.members.has(selected.idx) ? 1 : 0.08);
    }
    if (!info) return;
    if (!selected) { info.style.display = 'none'; info.innerHTML = ''; return; }
    const seen = {};
    const lines = [];
    for (const s of stories) {
      if (s.members.indexOf(selected.idx) < 0) continue;
      for (const other of s.members) {
        if (other === selected.idx) continue;
        const key = s.key + ':' + other;
        if (seen[key]) continue;
        seen[key] = true;
        const m = members[other];
        lines.push(`<div class="row"><span class="dot ${s.type}"></span>${m ? m.id + ' · ' + m.label : '?'}<em>${T.types[s.type].label}</em></div>`);
      }
    }
    info.innerHTML = `<div class="head">${selected.id} · ${selected.label}</div>` +
      (lines.length ? lines.join('') : '<div class="row empty">没有线系在它身上</div>');
    info.style.display = 'block';
  }

  function pickAt(ev) {
    const rect = renderer.domElement.getBoundingClientRect();
    pointer.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
    pointer.y = -((ev.clientY - rect.top) / rect.height) * 2 + 1;
    pickRc.setFromCamera(pointer, camera);
    const hit = pickRc.intersectObjects(memberMeshes, false)[0];
    return hit ? hit.object.userData.member : null;
  }

  function setupInteraction() {
    const el = renderer.domElement;
    el.addEventListener('pointermove', (ev) => {
      const m = pickAt(ev);
      if (m !== hovered) { hovered = m; refreshHighlight(); }
      el.style.cursor = m ? 'pointer' : '';
      if (tooltip) {
        if (m) {
          tooltip.textContent = m.id + ' · ' + m.label;
          tooltip.style.display = 'block';
          tooltip.style.left = (ev.clientX + 14) + 'px';
          tooltip.style.top = (ev.clientY + 12) + 'px';
        } else tooltip.style.display = 'none';
      }
    });
    el.addEventListener('pointerdown', (ev) => { downPos = [ev.clientX, ev.clientY]; });
    el.addEventListener('pointerup', (ev) => {
      if (!downPos) return;
      const moved = Math.hypot(ev.clientX - downPos[0], ev.clientY - downPos[1]);
      downPos = null;
      if (moved > 5) return;
      const m = pickAt(ev);
      selected = m === selected ? null : m;
      refreshHighlight();
      refreshSelection();
    });
    el.addEventListener('pointerleave', () => {
      hovered = null; refreshHighlight();
      if (tooltip) tooltip.style.display = 'none';
    });
  }

  // ---------- 模型钩子 ----------
  function onModel(name, modelGroup) {
    if (name === 'rays') {
      modelGroup.traverse((o) => {
        if (!o.isMesh) return;
        o.castShadow = false;
        o.receiveShadow = false;
      });
      return;
    }
    if (name !== 'prisms') return;
    modelGroup.updateMatrixWorld(true);
    modelGroup.traverse((o) => {
      if (!o.isMesh || !o.material) return;
      o.material = o.material.clone();
      const idx = members.length;
      const member = {
        mesh: o, name: o.name, idx,
        id: 'P' + String(idx + 1).padStart(2, '0'),
        label: labelFor(o.name),
      };
      o.userData.member = member;
      members.push(member);
      memberMeshes.push(o);
      if (o.name === 'source_box') sourceIdx = idx;
    });
    buildThreads();
    setupInteraction();
    refreshSelection();
  }

  // ---------- 逐帧更新 ----------
  function scanPulse(t) {
    const v = 0.55 * Math.sin(0.77 * t) + 0.30 * Math.sin(1.63 * t) + 0.15 * Math.sin(2.91 * t);
    return Math.max(0, Math.min(1, 0.42 + v * 0.72));
  }

  function update(t, dt) {
    const pulse = scanPulse(t);
    if (particleMat) {
      particleMat.uniforms.uTime.value = t;
      particleMat.uniforms.uPulse.value = pulse;
      const dim = particleMat.uniforms.uDim.value;
      for (let i = 0; i < threads.length; i++) {
        const th = threads[i];
        const o = th.mats[0].opacity + (th.targetOpacity - th.mats[0].opacity) * Math.min(1, dt * 6);
        for (const m of th.mats) {
          const b = m.userData.baseOpacity ?? 1;
          m.opacity = o * b;
          if (m.uniforms && m.uniforms.uOpacity) m.uniforms.uOpacity.value = o * b;
        }
        dim[i] = o;
      }
    }
    for (const h of hitSprites) h.m.opacity = 0.10 + 0.10 * (0.5 + 0.5 * Math.sin(t * 1.6 + h.phase));
    glowMat.opacity = 0.42 + 0.34 * pulse;
    const gs = 5 + 3 * pulse;
    glow.scale.set(gs, gs, 1);
    return pulse;
  }

  return { hidden: [], onModel, update };
}

function makeGlowTexture() {
  const c = document.createElement('canvas');
  c.width = 128; c.height = 128;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grad.addColorStop(0.00, 'rgba(255,255,255,0.95)');
  grad.addColorStop(0.18, 'rgba(255,255,255,0.45)');
  grad.addColorStop(0.50, 'rgba(255,255,255,0.10)');
  grad.addColorStop(1.00, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
