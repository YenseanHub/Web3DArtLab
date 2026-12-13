import * as THREE from 'three';

// 程序化混凝土微表面: 多尺度噪声 + 气孔坑洞 + 湿润斑驳, 零外部资源
export function createConcreteMaps(size = 384) {
  const hash = (x, y, seed) => {
    const s = Math.sin(x * 127.1 + y * 311.7 + seed) * 43758.5453;
    return s - Math.floor(s);
  };
  const vnoise = (x, y, seed) => {
    const ix = Math.floor(x), iy = Math.floor(y);
    const fx = x - ix, fy = y - iy;
    const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
    const a = hash(ix, iy, seed), b = hash(ix + 1, iy, seed);
    const c = hash(ix, iy + 1, seed), d = hash(ix + 1, iy + 1, seed);
    return (a * (1 - ux) + b * ux) * (1 - uy) + (c * (1 - ux) + d * ux) * uy;
  };
  const fbm = (x, y, seed) => {
    let v = 0, amp = 0.5, f = 1;
    for (let o = 0; o < 5; o++) {
      v += vnoise(x * f, y * f, seed + o * 13.7) * amp;
      f *= 2.03; amp *= 0.5;
    }
    return v;
  };

  // 气孔坑洞: 16x16 平铺网格, 每格一个随机凹坑, 跨边界连续
  const CELLS = 16;
  const cs = size / CELLS;
  const wrapCell = (v) => (v + CELLS) % CELLS;
  const pitField = (x, y) => {
    const cx = Math.floor(x / cs), cy = Math.floor(y / cs);
    let h = 0;
    for (let j = -1; j <= 1; j++) {
      for (let i = -1; i <= 1; i++) {
        const nx = cx + i, ny = cy + j;
        const gx = wrapCell(nx), gy = wrapCell(ny);
        const r1 = hash(gx, gy, 91.3), r2 = hash(gx, gy, 47.7), r3 = hash(gx, gy, 13.1);
        const px = (nx + 0.15 + r1 * 0.7) * cs;
        const py = (ny + 0.15 + r2 * 0.7) * cs;
        const rad = 2.0 + r3 * 5.5;
        const k = 1 - Math.min(Math.hypot(x - px, y - py) / rad, 1);
        h -= k * k * (0.16 + r3 * 0.22);
      }
    }
    return h;
  };

  const height = new Float32Array(size * size);
  const pit = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / size, v = y / size;
      const p = pitField(x, y);
      const i = y * size + x;
      pit[i] = -p;
      height[i] = fbm(u * 4, v * 4, 0) * 0.65 + fbm(u * 12, v * 12, 31.4) * 0.35 + p * 0.55;
    }
  }

  const wrap = (i) => (i + size) % size;
  const normalData = new Uint8Array(size * size * 4);
  const roughData = new Uint8Array(size * size * 4);
  const strength = 2.6;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = y * size + x;
      const dx = (height[y * size + wrap(x + 1)] - height[y * size + wrap(x - 1)]) * strength;
      const dy = (height[wrap(y + 1) * size + x] - height[wrap(y - 1) * size + x]) * strength;
      const len = Math.hypot(dx, dy, 1);
      const p = i * 4;
      normalData[p] = ((-dx / len) * 0.5 + 0.5) * 255;
      normalData[p + 1] = ((-dy / len) * 0.5 + 0.5) * 255;
      normalData[p + 2] = ((1 / len) * 0.5 + 0.5) * 255;
      normalData[p + 3] = 255;
      // 凸起被磨光、凹坑更粗糙、低频湿润区略降粗糙度
      const wet = vnoise(x / size * 3, y / size * 3, 77.7);
      const r = Math.max(0.34, Math.min(0.96, 0.74 - height[i] * 0.28 + pit[i] * 0.22 - wet * 0.10));
      roughData[p] = roughData[p + 1] = roughData[p + 2] = r * 255;
      roughData[p + 3] = 255;
    }
  }

  const normalMap = new THREE.DataTexture(normalData, size, size, THREE.RGBAFormat);
  const roughnessMap = new THREE.DataTexture(roughData, size, size, THREE.RGBAFormat);
  for (const t of [normalMap, roughnessMap]) {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(3, 3);
    t.needsUpdate = true;
  }
  return { normalMap, roughnessMap };
}

// 大气体积光: 沿太阳方向的柔和漏光带, 光片每帧朝向相机
export function createVolumetricShafts(scene, sunDirection, options = {}) {
  const p = { color: 0xdce9f7, intensity: 0.05, ...options };
  const group = new THREE.Group();
  group.name = 'AtmosphericShafts';

  const dir = sunDirection.clone().negate().normalize();   // 光传播方向: 太阳 -> 地面
  const shafts = [];

  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color(p.color) },
      uTime: { value: 0 },
      uIntensity: { value: p.intensity },
    },
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */`
      varying vec2 vUv;
      void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
    `,
    fragmentShader: /* glsl */`
      uniform vec3 uColor; uniform float uTime, uIntensity;
      varying vec2 vUv;
      void main(){
        float x = abs(vUv.x - 0.5) * 2.0;
        float across = exp(-x * x * 2.2);
        float along = smoothstep(0.0, 0.16, vUv.y) * (1.0 - smoothstep(0.5, 1.0, vUv.y));
        float flow = 0.88 + 0.12 * sin(uTime * 0.35 + vUv.y * 5.0 + vUv.x * 3.0);
        gl_FragColor = vec4(uColor, across * along * flow * uIntensity);
      }
    `,
  });

  // 起点落在框架缝隙上方, 沿光线方向延伸到海面
  const specs = [
    { x: -5.5, y: 9.5, z: -1, w: 5.0, len: 46 },
    { x:  0.5, y: 10,  z: -4, w: 6.5, len: 52 },
    { x:  5.5, y: 8.5, z:  1, w: 4.2, len: 42 },
  ];
  for (const s of specs) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(s.w, s.len), mat);
    m.position.set(s.x, s.y, s.z).addScaledVector(dir, s.len * 0.5);
    m.renderOrder = 14;
    group.add(m);
    shafts.push(m);
  }
  scene.add(group);

  const widthAxis = new THREE.Vector3();
  const normal = new THREE.Vector3();
  const toCam = new THREE.Vector3();
  const basis = new THREE.Matrix4();

  function update(time, camera) {
    mat.uniforms.uTime.value = time;
    for (const m of shafts) {
      toCam.copy(camera.position).sub(m.position).normalize();
      widthAxis.crossVectors(dir, toCam);
      if (widthAxis.lengthSq() < 1e-6) widthAxis.set(1, 0, 0);
      widthAxis.normalize();
      normal.crossVectors(widthAxis, dir).normalize();
      basis.makeBasis(widthAxis, dir, normal);
      m.quaternion.setFromRotationMatrix(basis);
    }
  }

  return { group, mat, update };
}
