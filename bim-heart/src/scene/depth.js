import * as THREE from 'three';

/**
 * 深海纵深 —— 三件套, 强化"苍茫深海 / 沉默深海"的文案意象:
 *   1. 寒冬飘雪 (snow): 大颗粒、明亮、缓慢飘落 + 横向摇摆
 *   2. 柱基深潜: 四根柱腿向水下延伸并渐隐, 暗示建筑扎进无底深海
 *   3. 静态水下光柱: 从水面缝隙漏下的几道冷光, 不随心跳闪动 (呼应"太阳光芒不要动")
 */

// 确定性伪随机, 与 debris.js 同风格
function pseudo(seed) {
  const x = Math.sin(seed * 12.9898 + 78.233) * 43758.5453;
  return x - Math.floor(x);
}

// ------------------------------------------------------------
// 1. 飘雪 —— 寒冬意象: 大颗粒、明亮、缓慢飘落的雪
// ------------------------------------------------------------
function createMarineSnow() {
  const COUNT = 2000;
  const pos = new Float32Array(COUNT * 3);
  const seed = new Float32Array(COUNT);
  const size = new Float32Array(COUNT);
  const layer = new Float32Array(COUNT);   // 0=近景 1=远景低空(填海平线空白带)

  // 相机在 (66,25,86), 距原点 108; 近景云半径只到 136, 相机"前方"(背离原点)
  // 仅有 28 单位粒子 —— 这就是海平线上方 26-40% 空白的根因。
  // 远景层单独铺到 r∈[140,500], 高度贴近海面, 投影后落在海平线附近。
  const FAR_RATIO = 0.38;   // 约 38% 粒子分配给远景层 (填充海平线带, 不喧宾夺主)
  for (let i = 0; i < COUNT; i++) {
    const s = i * 3.17 + 11.3;
    const u = pseudo(s);
    const a = pseudo(s + 1) * Math.PI * 2;
    const far = pseudo(s + 8.7) < FAR_RATIO;
    // ★ 近景/远景共用同一条连续半径 r∈[6,500], 避免两套幂次曲线在中间环带双双趋零
    const r = 6 + Math.pow(u, 1.35) * 494;
    let y;
    if (far) {
      // 远景层: 落在屏幕 35-45% 空白带需要"低于相机 + 近中景距离"。
      // 投影反推: y∈[-8,16], 距离 d∈[80,200] 时投影恰在 35-45%;
      // 所以高度压低到 y∈[-6,18], 半径按连续曲线自然覆盖 30~200 这一段
      y = -6 + Math.pow(pseudo(s + 2), 1.0) * 24;
      layer[i] = 1;
      // renderOrder=20 后点精灵完整显示(不再被海面切半截), 尺寸需相应收敛
      size[i] = 3.2 + pseudo(s + 4) * 3.6;
    } else {
      const band = i % 3;
      y = band === 0
        ? 18 + pseudo(s + 2) * 34
        : band === 1
          ? 1 + pseudo(s + 2) * 20
          : -26 + pseudo(s + 2) * 26;
      layer[i] = 0;
      size[i] = 1.5 + pseudo(s + 4) * 3.0;
    }
    pos[i * 3]     = Math.cos(a) * r;
    pos[i * 3 + 1] = y;
    pos[i * 3 + 2] = Math.sin(a) * r;
    seed[i] = pseudo(s + 3) * 100;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));
  geo.setAttribute('aSize', new THREE.BufferAttribute(size, 1));
  geo.setAttribute('aLayer', new THREE.BufferAttribute(layer, 1));

  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uColor: { value: new THREE.Color(0xd6e6f2) },   // 雪花: 近白的冷色
      uPulse: { value: 0 },   // 点击心脏后的生物光回应强度
    },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */`
      attribute float aSeed;
      attribute float aSize;
      attribute float aLayer;
      uniform float uTime;
      uniform float uPulse;
      varying float vFade;
      varying float vLayer;
      varying float vBio;
      void main() {
        vLayer = aLayer;
        vec3 p = position;
        float fall = uTime * (0.55 + fract(aSeed * 0.13) * 0.85);
        if (aLayer < 0.5) {
          // 近景: 统一 82 单位高度循环
          p.y = mod(p.y - fall + 30.0, 82.0) - 30.0;
        } else {
          // 远景: 独立循环 y∈[-6,18], 与初始高度范围一致 (统一 82 循环会甩偏)
          p.y = -6.0 + mod(p.y + 6.0 - fall * 0.4, 24.0);
        }
        p.x += sin(uTime * 0.30 + aSeed) * 1.8;
        p.z += cos(uTime * 0.25 + aSeed * 1.7) * 1.5;
        // 生物光: 仅水下柱基周围, pulse 期间提亮并旋绕
        float bioZone = (1.0 - smoothstep(14.0, 26.0, length(p.xz))) * smoothstep(1.0, -6.0, p.y);
        vBio = uPulse * bioZone;
        vec2 tang = vec2(-p.z, p.x) / max(length(p.xz), 1.0);
        p.xz += tang * vBio * 2.5 * sin(uTime * 0.8 + aSeed);
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mv;
        float dc = -mv.z;
        // 上限 13px: 雪是氛围层, 不允许放大成抢戏的光斑
        gl_PointSize = min(aSize * (300.0 / max(dc, 1.0)), 13.0);
        // 近景 120~200 淡出; 远景放宽到 380~560 才能让海平线附近的雪可见
        float farFade = 1.0 - smoothstep(aLayer < 0.5 ? 120.0 : 380.0,
                                        aLayer < 0.5 ? 200.0 : 560.0, dc);
        vFade = smoothstep(6.0, 20.0, dc) * farFade;
        // 水下/贴水面的雪平滑淡出 (宽范围 smoothstep, 不是硬切):
        // 雪落在水面就该融进雾里, 避免完整点精灵铺满水面显得"雪长在水里"
        vFade *= mix(0.12, 1.0, smoothstep(-6.0, 8.0, p.y));
        // 融雪区: 中央建筑正上方雪粒临近即融 —— 雪落不到它身上
        float meltZone = (1.0 - smoothstep(7.0, 9.5, max(abs(p.x), abs(p.z))))
                       * smoothstep(2.0, 3.5, p.y)
                       * (1.0 - smoothstep(9.0, 14.0, p.y));
        vFade *= 1.0 - meltZone * 0.95;
      }
    `,
    fragmentShader: /* glsl */`
      uniform vec3 uColor;
      varying float vFade;
      varying float vLayer;
      varying float vBio;
      void main() {
        vec2 c = gl_PointCoord - 0.5;
        float d = length(c);
        // 六角雪花: 中心亮核 + 六条辐射臂 + 柔和外圈
        float ang = atan(c.y, c.x);
        float arms = pow(abs(cos(ang * 3.0)), 8.0);        // 6 条臂
        float core = 1.0 - smoothstep(0.06, 0.18, d);
        float ray  = arms * (1.0 - smoothstep(0.16, 0.48, d));
        float halo = 1.0 - smoothstep(0.20, 0.48, d);        // 外圈柔光保留体积
        float mask = max(core + ray * 0.85, halo * 0.28);
        // 远景雪更淡地融进雾里, 近景雪也压低亮度退居氛围层
        float alpha = mask * vFade * mix(0.34, 0.20, vLayer);
        // 青蓝生物光: 冷光回应暖光, 旋绕几秒后沉回黑暗
        vec3 col = mix(uColor, vec3(0.30, 0.85, 1.00), clamp(vBio, 0.0, 1.0));
        alpha += mask * vBio * 0.55;
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });

  const points = new THREE.Points(geo, mat);
  points.name = 'MarineSnow';
  points.frustumCulled = false;
  // ★ 必须晚于海面(renderOrder=10)绘制: 海面后画且 alpha≈1 会把先画的雪花
  // 点精灵下半截覆盖掉, 在海平线处形成一条整齐的"半截雪花"硬裁切线。
  // 保留 depthTest=true, 雪花仍被框架/心脏/残骸正确遮挡, 水下粒子由深度剔除。
  points.renderOrder = 20;
  return { points, mat };
}

// ------------------------------------------------------------
// 1b. 生物光云: 集中柱基周围的青蓝微光, 平时完全隐没,
// ------------------------------------------------------------
// pulse 期间提亮旋绕 —— 深海回应心跳。depthTest 关闭让光"透"出水面
// (水下粒子否则会被海面深度剔除), 加法混合低alpha保持幽微。
function createBioCloud() {
  const COUNT = 320;
  const pos = new Float32Array(COUNT * 3);
  const seed = new Float32Array(COUNT);
  const size = new Float32Array(COUNT);
  const roots = [[-6.2, -6.2], [-6.2, 6.2], [6.2, -6.2], [6.2, 6.2]];
  for (let i = 0; i < COUNT; i++) {
    const s = i * 5.71 + 2.9;
    const r0 = roots[i % 4];
    const a = pseudo(s) * Math.PI * 2;
    const r = 0.6 + Math.pow(pseudo(s + 1), 0.7) * 5.2;
    pos[i * 3] = r0[0] + Math.cos(a) * r;
    pos[i * 3 + 1] = -0.8 - pseudo(s + 2) * 11.0;
    pos[i * 3 + 2] = r0[1] + Math.sin(a) * r;
    seed[i] = pseudo(s + 3) * 100;
    size[i] = 1.4 + pseudo(s + 4) * 2.2;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));
  geo.setAttribute('aSize', new THREE.BufferAttribute(size, 1));

  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uPulse: { value: 0 },
    },
    transparent: true,
    depthWrite: false,
    depthTest: false,
    blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */`
      attribute float aSeed;
      attribute float aSize;
      uniform float uTime;
      uniform float uPulse;
      varying float vGlow;
      void main() {
        vec3 p = position;
        // 旋绕: pulse 期间绕原点缓转 + 上下浮游
        float ang = uTime * 0.35 * uPulse + aSeed * 0.02;
        float ca = cos(ang), sa = sin(ang);
        p.xz = mat2(ca, -sa, sa, ca) * p.xz;
        p.y += sin(uTime * 0.7 + aSeed) * 0.6;
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mv;
        float dc = -mv.z;
        gl_PointSize = min(aSize * (300.0 / max(dc, 1.0)), 6.0);
        float flicker = 0.55 + 0.45 * sin(uTime * 2.2 + aSeed * 7.0);
        vGlow = uPulse * flicker * (1.0 - smoothstep(60.0, 120.0, dc))
              * smoothstep(6.0, 14.0, dc);   // 近相机淡出, 避免大光点贴脸
      }
    `,
    fragmentShader: /* glsl */`
      varying float vGlow;
      void main() {
        vec2 c = gl_PointCoord - 0.5;
        float d = length(c);
        float mask = 1.0 - smoothstep(0.1, 0.5, d);
        vec3 col = vec3(0.30, 0.85, 1.00);
        gl_FragColor = vec4(col, mask * vGlow * 0.26);
      }
    `,
  });
  const points = new THREE.Points(geo, mat);
  points.name = 'BioCloud';
  points.frustumCulled = false;
  points.renderOrder = 21;
  return { points, mat };
}

// ------------------------------------------------------------
// 2. 柱基深潜 (四柱水下部分向更深处渐隐)
// ------------------------------------------------------------
function createPillarRoots() {
  const group = new THREE.Group();
  group.name = 'PillarRoots';
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color(0x101d2a) },
      uTop:   { value: -3.5 },
      uBottom:{ value: -34.0 },
    },
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    vertexShader: /* glsl */`
      varying float vY;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vY = wp.y;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */`
      uniform vec3 uColor;
      uniform float uTop, uBottom;
      varying float vY;
      void main() {
        // 越深越透明, 溶进黑暗
        float a = smoothstep(uBottom, uTop, vY);
        a = pow(a, 1.4) * 0.75;
        gl_FragColor = vec4(uColor, a);
      }
    `,
  });

  const half = 14.0 / 2 - 1.6 / 2;   // slab_side=14, pillar_side=1.6 -> 6.2
  const top = -3.5, bottom = -34.0;
  const h = top - bottom;
  const geo = new THREE.BoxGeometry(1.6, h, 1.6);
  for (const [x, z] of [[-half, -half], [-half, half], [half, -half], [half, half]]) {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, (top + bottom) / 2, z);
    m.renderOrder = 1;   // 海面之前绘制
    group.add(m);
  }
  return group;
}

// ------------------------------------------------------------
// 3. 静态水下光柱 (冷光, 不随心跳)
// ------------------------------------------------------------
function createLightShafts() {
  const group = new THREE.Group();
  group.name = 'LightShafts';
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color(0x6b8ba8) },
    },
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */`
      varying float vT;   // 0 底 -> 1 顶
      varying float vEdge;
      void main() {
        vT = uv.y;
        vEdge = abs(uv.x - 0.5) * 2.0;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */`
      uniform vec3 uColor;
      varying float vT;
      varying float vEdge;
      void main() {
        // 顶部亮、底部渐隐; 横向柔和衰减 (不硬切边)
        float v = smoothstep(0.0, 1.0, vT);
        float edge = 1.0 - smoothstep(0.0, 1.0, vEdge);
        gl_FragColor = vec4(uColor, v * edge * 0.10);
      }
    `,
  });

  // 几道从水面缝隙斜射下来的冷光, 方向大致沿太阳 (-0.75, -1, -0.6)
  const specs = [
    { x: -2, z: -2, w: 4.5, h: 30, tilt: 0.22 },
    { x:  9, z: -8, w: 3.0, h: 26, tilt: 0.18 },
    { x: -14, z: 10, w: 3.8, h: 28, tilt: 0.26 },
    { x: 20, z: 16, w: 2.6, h: 24, tilt: 0.15 },
  ];
  for (const s of specs) {
    const geo = new THREE.PlaneGeometry(s.w, s.h);
    const m = new THREE.Mesh(geo, mat);
    m.position.set(s.x, -s.h / 2 + 0.5, s.z);
    m.rotation.set(0, 0.4, s.tilt);
    m.renderOrder = 1;
    group.add(m);
    // 交叉第二片, 体积感
    const m2 = new THREE.Mesh(geo, mat);
    m2.position.copy(m.position);
    m2.rotation.set(0, 0.4 + Math.PI / 2, s.tilt * 0.7);
    m2.renderOrder = 1;
    group.add(m2);
  }
  return group;
}

export function createDepth(scene) {
  const snow = createMarineSnow();
  const bio = createBioCloud();
  const roots = createPillarRoots();
  const shafts = createLightShafts();
  scene.add(snow.points);
  scene.add(bio.points);
  scene.add(roots);
  scene.add(shafts);

  return {
    // 倒影渲染时隐藏水下元素, 避免镜像相机拍到水下的东西
    hidden: [snow.points, bio.points, roots, shafts],
    update(t) {
      snow.mat.uniforms.uTime.value = t;
      bio.mat.uniforms.uTime.value = t;
    },
    updatePulse(pulse) {
      snow.mat.uniforms.uPulse.value = pulse;
      bio.mat.uniforms.uPulse.value = pulse;
    },
  };
}
