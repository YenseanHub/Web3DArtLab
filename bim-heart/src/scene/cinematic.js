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

// 血肉微表面: 脊状噪声做血管沟回 + 细颗粒, 比混凝土柔和得多
export function createFleshMaps(size = 256) {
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
    for (let o = 0; o < 4; o++) {
      v += vnoise(x * f, y * f, seed + o * 17.3) * amp;
      f *= 2.11; amp *= 0.5;
    }
    return v;
  };

  const height = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / size, v = y / size;
      const ridge = Math.pow(1 - Math.abs(2 * fbm(u * 7, v * 7, 5.1) - 1), 2.2);
      height[y * size + x] =
        fbm(u * 5, v * 5, 11.7) * 0.45 + ridge * 0.35 + fbm(u * 26, v * 26, 3.3) * 0.20;
    }
  }

  const wrap = (i) => (i + size) % size;
  const normalData = new Uint8Array(size * size * 4);
  const roughData = new Uint8Array(size * size * 4);
  const strength = 1.5;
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
      // 沟回处略粗糙、湿亮斑块更光滑: 湿润血肉的不均匀高光
      const wet = vnoise(x / size * 4, y / size * 4, 29.4);
      const r = Math.max(0.26, Math.min(0.72, 0.50 - height[i] * 0.16 - wet * 0.14));
      roughData[p] = roughData[p + 1] = roughData[p + 2] = r * 255;
      roughData[p + 3] = 255;
    }
  }

  const normalMap = new THREE.DataTexture(normalData, size, size, THREE.RGBAFormat);
  const roughnessMap = new THREE.DataTexture(roughData, size, size, THREE.RGBAFormat);
  for (const t of [normalMap, roughnessMap]) {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(2, 2);
    t.needsUpdate = true;
  }
  return { normalMap, roughnessMap };
}

// 共享 2D 值噪声 —— 雪盖/融雪注入共用
export const MICRO_NOISE_GLSL = /* glsl */`
  float microHash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float microNoise(vec2 p){
    vec2 i = floor(p), f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(mix(microHash(i), microHash(i + vec2(1.0, 0.0)), u.x),
               mix(microHash(i + vec2(0.0, 1.0)), microHash(i + vec2(1.0, 1.0)), u.x), u.y);
  }
`;

// 残骸厚雪: 世界朝上的面累积雪盖, 沿法线微位移做出"厚度",
// 雪面高粗糙度近白 —— 散落的构件被冬天覆盖
export function applySnowCoat(material, depth = 0.26) {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uSnowDepth = { value: depth };
    shader.vertexShader = `
      varying float vSnow;
      uniform float uSnowDepth;
      ${MICRO_NOISE_GLSL}
    ` + shader.vertexShader.replace('#include <begin_vertex>', /* glsl */`
      #include <begin_vertex>
      vec4 snowWp = modelMatrix * vec4(transformed, 1.0);
      vec3 snowWn = normalize(mat3(modelMatrix) * normal);
      float snowUp = smoothstep(0.30, 0.62, snowWn.y);
      float snowMask = snowUp * (0.78 + 0.22 * microNoise(snowWp.xz * 0.7));
      transformed += normal * snowMask * uSnowDepth;
      vSnow = snowMask;
    `);
    shader.fragmentShader = `
      varying float vSnow;
    ` + shader.fragmentShader
      .replace('#include <color_fragment>', /* glsl */`
        #include <color_fragment>
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.93, 0.97, 1.00), vSnow);
      `)
      .replace('#include <roughnessmap_fragment>', /* glsl */`
        #include <roughnessmap_fragment>
        roughnessFactor = mix(roughnessFactor, 0.94, vSnow);
      `);
  };
  return material;
}

// 中央建筑融雪: 不积雪 —— 水线湿带 + 顶面融化水膜,
// 心的温度从混凝土里渗出来 (初心未变)
export function applyMeltWet(material) {
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = `
      varying float vWet;
      varying float vMelt;
      ${MICRO_NOISE_GLSL}
    ` + shader.vertexShader.replace('#include <begin_vertex>', /* glsl */`
      #include <begin_vertex>
      vec4 wetWp = modelMatrix * vec4(transformed, 1.0);
      vec3 wetWn = normalize(mat3(modelMatrix) * normal);
      vWet = smoothstep(1.5, 0.3, wetWp.y) * smoothstep(-1.4, -0.2, wetWp.y);
      vMelt = smoothstep(0.5, 0.8, wetWn.y) * smoothstep(0.42, 0.72, microNoise(wetWp.xz * 0.55));
    `);
    shader.fragmentShader = `
      varying float vWet;
      varying float vMelt;
    ` + shader.fragmentShader
      .replace('#include <color_fragment>', /* glsl */`
        #include <color_fragment>
        diffuseColor.rgb *= 1.0 - 0.42 * vWet - 0.28 * vMelt;
      `)
      .replace('#include <roughnessmap_fragment>', /* glsl */`
        #include <roughnessmap_fragment>
        roughnessFactor = mix(roughnessFactor, 0.26, clamp(vWet * 0.85 + vMelt, 0.0, 1.0));
      `);
  };
  return material;
}

// 大气体积光: 沿太阳方向的柔和漏光带, 光片每帧朝向相机
export function createVolumetricShafts(scene, sunDirection) {
  const group = new THREE.Group();
  group.name = 'AtmosphericShafts';

  const dir = sunDirection.clone().negate().normalize();   // 光传播方向: 太阳 -> 地面
  const shafts = [];

  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color(0xdce9f7) },
      uTime: { value: 0 },
      uIntensity: { value: 0.05 },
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
