import * as THREE from 'three';

/**
 * 「流动的信息」特效层 —— 信息内容分两路 (纯 Three.js / GLSL):
 *  1. BIM 构件数据流: 混凝土 / 钢筋 / 构件编号 / 标高 / 轴网 / 悬挑与加腋尺寸,
 *     沿柱身竖排 (字符正立) 与梁面横排流动;
 *  2. 有温度的信息: 手稿原句与日常关怀语句, 沿双层框架回路循环、
 *     并以单字 (美 好 鼓 励 温 暖 …) 沿地平线椭圆环不息环流;
 *  3. 沿柱轴的数据光点。
 * 接口: { update(t, dt) -> pulse, stats }
 */
export function createFlow(scene, structure, F) {
  const group = new THREE.Group();
  group.name = 'InformationFlow';
  scene.add(group);

  const uTime = { value: 0 };
  // 同步提升层: 层高度经过处文字提亮 (ambience 层驱动)
  const uLiftY = { value: -100 };
  const uWaveA = { value: 0 };
  const techColor = new THREE.Color(F.color);
  const warmColor = new THREE.Color(F.warm);

  // 文字丝带贴图: 横排 (梁 / 框架) 与竖排 (柱身, 字符正立叠置)
  const techH = makeRibbon(F.techText, false, F.techFont);
  const techV = makeRibbon(F.techText, true, F.techFont);
  const warmH = makeRibbon(F.warmText, false, F.warmFont);
  const ringAtlas = makeGlyphAtlas(F.ringChars, F.warmFont);

  const RIBBON_VERT = /* glsl */`
    varying vec2 vUv;
    varying vec3 vWorld;
    void main() {
      vUv = uv;
      vWorld = (modelMatrix * vec4(position, 1.0)).xyz;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `;
  const RIBBON_FRAG = /* glsl */`
    uniform sampler2D uMap;
    uniform float uRepeat, uScroll, uPhase, uTime, uOpacity, uVertical, uLiftY, uWaveA;
    uniform vec3 uColor;
    varying vec2 vUv;
    varying vec3 vWorld;
    void main() {
      float along = vUv.x * uRepeat + uPhase + uTime * uScroll;
      // 偶发 glitch: 全息信号的不稳定感
      float glitch = step(0.992, fract(sin(floor(uTime * 2.0) * 91.7) * 43758.5453));
      along += glitch * 0.015 * sin(vUv.y * 40.0 + uTime * 30.0);
      // 竖排: 横向镜像补偿, 保证从柱外读字为正
      vec2 auv = uVertical > 0.5
        ? vec2(1.0 - vUv.y, along)
        : vec2(along, vUv.y);
      float a = texture2D(uMap, auv).r;
      float fade = smoothstep(0.0, 0.04, vUv.x) * smoothstep(1.0, 0.96, vUv.x);
      float boost = uWaveA * smoothstep(2.2, 0.0, abs(vWorld.y - uLiftY));
      float scan = 0.9 + 0.1 * sin(vWorld.y * 46.0 + uTime * 6.0);   // 扫描线
      gl_FragColor = vec4(uColor, a * fade * uOpacity * (1.0 + boost * 1.6) * scan);
    }
  `;

  let strips = 0;
  const X = new THREE.Vector3(), Y = new THREE.Vector3(), Z = new THREE.Vector3();
  const basis = new THREE.Matrix4();
  const c = new THREE.Vector3();

  // 文字丝带贴面: 局部 X = 流向, 局部 Z = 面法线; speed 带符号 (沿流向为正)
  // phaseMeters: 回路中本段起点里程, 保证文字跨段连续循环
  function addRibbon(center, streamDir, normalDir, length, width, ribbon, speed, color, vertical, phaseMeters = 0) {
    const img = ribbon.image;
    const px = vertical ? img.height : img.width;
    const cross = vertical ? img.width : img.height;
    const worldLen = px * (width / cross);   // 贴图一幅对应的世界长度
    const mat = new THREE.ShaderMaterial({
      uniforms: {
        uTime,
        uMap: { value: ribbon },
        uRepeat: { value: length / worldLen },
        uScroll: { value: -speed / worldLen },
        uPhase: { value: phaseMeters / worldLen },
        uOpacity: { value: F.opacity },
        uVertical: { value: vertical ? 1 : 0 },
        uColor: { value: color },
        uLiftY, uWaveA,
      },
      vertexShader: RIBBON_VERT,
      fragmentShader: RIBBON_FRAG,
      transparent: true, depthWrite: false,
      blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(length, width), mat);
    Z.copy(normalDir).normalize();
    if (vertical || Math.abs(Z.y) > 0.9) {
      // 顶面: 字顶背离流向右侧, 从外侧俯视可读
      X.copy(streamDir).normalize();
      Y.crossVectors(Z, X);
    } else {
      // 竖面横排: 字顶 = 世界上, 正面 = 外法线; 可读流向 = UP x N
      Y.set(0, 1, 0);
      X.crossVectors(Y, Z);
    }
    basis.makeBasis(X, Y, Z);
    mesh.quaternion.setFromRotationMatrix(basis);
    mesh.position.copy(center);
    mesh.renderOrder = 12;
    group.add(mesh);
    strips++;
  }

  const UP = new THREE.Vector3(0, 1, 0);
  const NX = new THREE.Vector3(1, 0, 0), NZ = new THREE.Vector3(0, 0, 1);
  const NXn = new THREE.Vector3(-1, 0, 0), NZn = new THREE.Vector3(0, 0, -1);

  // ---------- 1. 柱身 / 穿心柱: BIM 数据竖排流动 ----------
  const channels = [...structure.beams, structure.core];
  for (let i = 0; i < channels.length; i++) {
    const b = channels[i];
    const y0 = b.y0 + 0.5, y1 = b.y1 - 0.5;
    const len = y1 - y0;
    const mid = (y0 + y1) / 2;
    const off = b.half + 0.04;
    const w = b.half * 2 * 0.72;
    const speed = F.speed * (0.8 + ((i * 37) % 10) * 0.05) * (b.dir >= 0 ? 1 : -1);
    addRibbon(c.set(b.x, mid, b.z + off), UP, NZ, len, w, techV, speed, techColor, true);
    addRibbon(c.set(b.x, mid, b.z - off), UP, NZn, len, w, techV, speed, techColor, true);
    addRibbon(c.set(b.x + off, mid, b.z), UP, NX, len, w, techV, speed, techColor, true);
    addRibbon(c.set(b.x - off, mid, b.z), UP, NXn, len, w, techV, speed, techColor, true);
  }

  // ---------- 2. 双层框架顶面: 温暖语句沿回路循环 ----------
  structure.frames.forEach((f, fi) => {
    const s = fi === 0 ? 1 : -1;        // 上下两层反向环流
    const y = f.topY + 0.03;
    const L = f.c * 2;
    const speed = F.speed * 0.8;
    const w = 0.8;
    const ph = s > 0 ? [0, L, 2 * L, 3 * L] : [0, 3 * L, 2 * L, L];
    addRibbon(c.set(0, y, f.c), new THREE.Vector3(s, 0, 0), UP, L, w, warmH, speed, warmColor, false, ph[0]);
    addRibbon(c.set(f.c, y, 0), new THREE.Vector3(0, 0, -s), UP, L, w, warmH, speed, warmColor, false, ph[1]);
    addRibbon(c.set(0, y, -f.c), new THREE.Vector3(-s, 0, 0), UP, L, w, warmH, speed, warmColor, false, ph[2]);
    addRibbon(c.set(-f.c, y, 0), new THREE.Vector3(0, 0, s), UP, L, w, warmH, speed, warmColor, false, ph[3]);
  });

  // ---------- 3. 悬挑梁 / 一品框架梁: BIM 数据沿跨向 / 挑出方向 ----------
  structure.cantilevers.forEach((q) => {
    const dir = new THREE.Vector3(q.dirX, 0, q.dirZ);
    const side = new THREE.Vector3(q.dirZ, 0, -q.dirX);
    const L = q.len - 0.5;
    const mid = q.len / 2;
    const speed = F.speed * 1.1;
    const cx = q.x + q.dirX * mid, cz = q.z + q.dirZ * mid;
    const yMid = q.topY - (q.d0 + q.d1) * 0.25;
    addRibbon(c.set(cx, q.topY + 0.03, cz), dir, UP, L, 0.7, techH, speed, techColor, false);
    addRibbon(c.set(cx + side.x * (q.w / 2 + 0.04), yMid, cz + side.z * (q.w / 2 + 0.04)),
      dir, side, L, 0.6, techH, speed, techColor, false);
    addRibbon(c.set(cx - side.x * (q.w / 2 + 0.04), yMid, cz - side.z * (q.w / 2 + 0.04)),
      dir, side.clone().negate(), L, 0.6, techH, speed, techColor, false);
  });
  structure.portalBeams.forEach((p) => {
    const dir = new THREE.Vector3(p.dirX, 0, p.dirZ);
    const n = new THREE.Vector3(p.nX, 0, p.nZ);
    const L = p.len - 1.2;
    const speed = F.speed * 0.9;
    addRibbon(c.set(p.x, p.topY + 0.03, p.z), dir, UP, L, 0.7, techH, speed, techColor, false);
    addRibbon(c.set(p.x + n.x * (p.w / 2 + 0.04), p.y, p.z + n.z * (p.w / 2 + 0.04)),
      dir, n, L, 0.6, techH, speed, techColor, false);
  });

  // ---------- 4. 地平线椭圆环: 温暖单字不息环流 ----------
  const R = structure.ring;
  const N = F.ringGlyphs;
  const glyphCount = F.ringChars.length;
  const aOffset = new Float32Array(N);
  const aSpeed = new Float32Array(N);
  const aGlyph = new Float32Array(N);
  const aSize = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    aOffset[i] = i / N;
    aSpeed[i] = F.ringSpeed * (0.85 + ((i * 13) % 7) * 0.05);
    aGlyph[i] = i % glyphCount;
    aSize[i] = 1.7 + ((i * 29) % 5) * 0.3;
  }
  const ringGeo = new THREE.BufferGeometry();
  ringGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 3), 3));
  ringGeo.setAttribute('aOffset', new THREE.BufferAttribute(aOffset, 1));
  ringGeo.setAttribute('aSpeed', new THREE.BufferAttribute(aSpeed, 1));
  ringGeo.setAttribute('aGlyph', new THREE.BufferAttribute(aGlyph, 1));
  ringGeo.setAttribute('aSize', new THREE.BufferAttribute(aSize, 1));
  const ringMat = new THREE.ShaderMaterial({
    uniforms: {
      uTime,
      uAtlas: { value: ringAtlas },
      uGlyphs: { value: glyphCount },
      uOpacity: { value: F.opacity },
      uColor: { value: warmColor },
      uRx: { value: R.rx }, uRz: { value: R.rz }, uY: { value: R.y },
    },
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */`
      attribute float aOffset, aSpeed, aGlyph, aSize;
      uniform float uTime, uRx, uRz, uY;
      varying float vGlyph, vFade;
      void main() {
        float ang = aOffset * 6.2831853 + uTime * aSpeed;
        vec3 p = vec3(cos(ang) * uRx,
                      uY + sin(ang * 3.0 + uTime * 0.8) * 0.22,
                      sin(ang) * uRz);
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = clamp(aSize * (300.0 / max(-mv.z, 1.0)), 3.0, 28.0);
        vGlyph = aGlyph;
        vFade = 0.75 + 0.25 * sin(uTime * 1.3 + aOffset * 40.0);
      }
    `,
    fragmentShader: /* glsl */`
      uniform sampler2D uAtlas;
      uniform float uGlyphs, uOpacity;
      uniform vec3 uColor;
      varying float vGlyph, vFade;
      void main() {
        vec2 pc = vec2(gl_PointCoord.x, 1.0 - gl_PointCoord.y);
        vec2 auv = vec2((vGlyph + pc.x) / uGlyphs, pc.y);
        float a = texture2D(uAtlas, auv).r;
        gl_FragColor = vec4(uColor, a * vFade * uOpacity);
      }
    `,
  });
  const ringPoints = new THREE.Points(ringGeo, ringMat);
  ringPoints.frustumCulled = false;
  ringPoints.renderOrder = 18;
  group.add(ringPoints);

  // ---------- 5. 沿柱轴的数据光点 ----------
  const PER = F.dotsPerBeam;
  const M = channels.length * PER;
  const aStart = new Float32Array(M * 3);
  const aEnd = new Float32Array(M * 3);
  const aOff = new Float32Array(M);
  const aSpd = new Float32Array(M);
  const aSeed = new Float32Array(M);
  const aW = new Float32Array(M);
  let k = 0;
  for (let li = 0; li < channels.length; li++) {
    const b = channels[li];
    for (let j = 0; j < PER; j++, k++) {
      aStart[k * 3] = b.x; aStart[k * 3 + 1] = b.y0 + 0.8; aStart[k * 3 + 2] = b.z;
      aEnd[k * 3] = b.x; aEnd[k * 3 + 1] = b.y1 - 0.8; aEnd[k * 3 + 2] = b.z;
      aOff[k] = j / PER;
      aSpd[k] = (0.10 + ((li * 7 + j) % 5) * 0.016) * (b.dir >= 0 ? 1 : -1);
      aSeed[k] = (li * 13.7 + j * 2.31) % 100;
      aW[k] = ((li * 3 + j) % 9 === 0) ? 1 : 0;
    }
  }
  const dotGeo = new THREE.BufferGeometry();
  dotGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(M * 3), 3));
  dotGeo.setAttribute('aStart', new THREE.BufferAttribute(aStart, 3));
  dotGeo.setAttribute('aEnd', new THREE.BufferAttribute(aEnd, 3));
  dotGeo.setAttribute('aOffset', new THREE.BufferAttribute(aOff, 1));
  dotGeo.setAttribute('aSpeed', new THREE.BufferAttribute(aSpd, 1));
  dotGeo.setAttribute('aSeed', new THREE.BufferAttribute(aSeed, 1));
  dotGeo.setAttribute('aWarm', new THREE.BufferAttribute(aW, 1));
  const dotMat = new THREE.ShaderMaterial({
    uniforms: { uTime, uIntensity: { value: 1.0 } },
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */`
      attribute vec3 aStart, aEnd;
      attribute float aOffset, aSpeed, aSeed, aWarm;
      uniform float uTime, uIntensity;
      varying float vFade, vWarm;
      void main() {
        float t = fract(aOffset + uTime * aSpeed);
        vec3 p = mix(aStart, aEnd, t);
        p += vec3(sin(uTime * 2.1 + aSeed), cos(uTime * 1.7 + aSeed * 1.3),
                  sin(uTime * 1.4 + aSeed * 2.1)) * 0.10;
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mv;
        float along = sin(t * 3.14159265);
        gl_PointSize = min((1.6 + 3.0 * along) * (300.0 / max(-mv.z, 1.0)), 15.0);
        vFade = along * uIntensity;
        vWarm = aWarm;
      }
    `,
    fragmentShader: /* glsl */`
      varying float vFade, vWarm;
      void main() {
        vec2 q = gl_PointCoord - 0.5;
        float d = length(q);
        float core = 1.0 - smoothstep(0.0, 0.16, d);
        float halo = 1.0 - smoothstep(0.10, 0.50, d);
        vec3 col = mix(vec3(0.20, 0.80, 1.00), vec3(1.00, 0.72, 0.32), vWarm);
        gl_FragColor = vec4(col, (core * 0.95 + halo * 0.32) * vFade);
      }
    `,
  });
  const dots = new THREE.Points(dotGeo, dotMat);
  dots.frustumCulled = false;
  dots.renderOrder = 18;
  group.add(dots);

  function update(t) {
    uTime.value = t;
    const pulse = 0.5 + 0.5 * Math.sin(t * 1.35) * (0.85 + 0.15 * Math.sin(t * 0.37));
    dotMat.uniforms.uIntensity.value = 0.85 + 0.35 * pulse;
    return Math.max(0, Math.min(1, pulse));
  }

  return {
    update,
    stats: { strips, ringGlyphs: N, dots: M },
    wave: { uLiftY, uWaveA },
  };
}

// 文字丝带: 一幅贴图 = 一段循环文本 (尾部分隔符保证 repeat 无缝)
function makeRibbon(text, vertical, font) {
  const cell = 96;
  const cv = document.createElement('canvas');
  const g = cv.getContext('2d');
  g.font = font;
  if (vertical) {
    const chars = [...text];
    cv.width = cell;
    cv.height = chars.length * 76;
    const gg = cv.getContext('2d');
    gg.font = font;
    gg.fillStyle = '#ffffff';
    gg.textAlign = 'center';
    gg.textBaseline = 'middle';
    chars.forEach((ch, i) => gg.fillText(ch, cell / 2, i * 76 + 38));
  } else {
    const w = Math.ceil(g.measureText(text).width) + 8;
    cv.width = w;
    cv.height = cell;
    const gg = cv.getContext('2d');
    gg.font = font;
    gg.fillStyle = '#ffffff';
    gg.textAlign = 'left';
    gg.textBaseline = 'middle';
    gg.fillText(text, 4, cell / 2 + 2);
  }
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  return tex;
}

// 环流单字图集
function makeGlyphAtlas(glyphs, font) {
  const cell = 64;
  const cv = document.createElement('canvas');
  cv.width = cell * glyphs.length;
  cv.height = cell;
  const g = cv.getContext('2d');
  g.fillStyle = '#ffffff';
  g.font = font;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  for (let i = 0; i < glyphs.length; i++) {
    g.fillText(glyphs[i], i * cell + cell / 2, cell / 2 + 2);
  }
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}
