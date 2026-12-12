import * as THREE from 'three';
import { makeTagSprite } from './annotations.js';

/**
 * 氛围 / 叙事层 (附加层, 不改主体):
 *  2. 环流方向 chevron (椭圆环 + 柱流, 屏幕空间对齐运动方向);
 *  3. 地平线排线盘 (同心排线 + 缓慢扫描掠光, 极淡);
 *  4. 柱侧虚线流动轨迹 (dash 偏移随流速移动);
 *  7. 同步提升层 (下限→上限滑升的水平框线, 经过处文字提亮) + 线框数字孪生闪现;
 *  8. 「你 / 我」双暖光点沿框架回路反向行走, 相遇爆点并浮现温暖语句。
 */
export function createAmbience(scene, structure, T, flow) {
  const group = new THREE.Group();
  group.name = 'AmbienceNarrative';
  scene.add(group);
  const cyan = new THREE.Color(T.flow.color);
  const warm = new THREE.Color(T.flow.warm);
  const uTime = { value: 0 };
  const R = structure.ring;

  // ---------- 2. chevron 方向箭头 ----------
  const CHEV_VERT = /* glsl */`
    attribute float aOffset, aSpeed, aSize, aDir;
    attribute vec3 aStart, aEnd;
    uniform float uTime, uRx, uRz, uY, uMode;
    varying float vRot, vFade;
    void main() {
      vec3 p, tangent;
      if (uMode < 0.5) {
        float ang = aOffset * 6.2831853 + uTime * aSpeed;
        p = vec3(cos(ang) * uRx, uY, sin(ang) * uRz);
        tangent = normalize(vec3(-sin(ang) * uRx, 0.0, cos(ang) * uRz));
      } else {
        float t = fract(aOffset + uTime * aSpeed);
        p = mix(aStart, aEnd, t);
        tangent = vec3(0.0, aDir, 0.0);
      }
      vec4 mv = modelViewMatrix * vec4(p, 1.0);
      gl_Position = projectionMatrix * mv;
      vec2 vt = (modelViewMatrix * vec4(tangent, 0.0)).xy;
      vRot = atan(vt.y, vt.x);
      gl_PointSize = clamp(aSize * (300.0 / max(-mv.z, 1.0)), 2.0, 22.0);
      vFade = 0.55 + 0.25 * sin(uTime * 1.1 + aOffset * 30.0);
    }
  `;
  const CHEV_FRAG = /* glsl */`
    uniform vec3 uColor;
    uniform float uOpacity;
    varying float vRot, vFade;
    void main() {
      vec2 q = gl_PointCoord - 0.5;
      float c = cos(vRot), s = sin(vRot);
      vec2 p = vec2(c * q.x + s * q.y, -s * q.x + c * q.y);
      float w = 0.36 - (p.x + 0.36) * 0.5;
      float mask = smoothstep(0.10, 0.035, abs(abs(p.y) - w))
                 * smoothstep(0.40, 0.30, abs(p.x))
                 * step(-0.36, p.x);
      gl_FragColor = vec4(uColor, mask * vFade * uOpacity);
    }
  `;
  function chevSystem(mode, count, fill) {
    const aOffset = new Float32Array(count), aSpeed = new Float32Array(count);
    const aSize = new Float32Array(count), aDir = new Float32Array(count);
    const aStart = new Float32Array(count * 3), aEnd = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) fill(i, { aOffset, aSpeed, aSize, aDir, aStart, aEnd });
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 3), 3));
    geo.setAttribute('aOffset', new THREE.BufferAttribute(aOffset, 1));
    geo.setAttribute('aSpeed', new THREE.BufferAttribute(aSpeed, 1));
    geo.setAttribute('aSize', new THREE.BufferAttribute(aSize, 1));
    geo.setAttribute('aDir', new THREE.BufferAttribute(aDir, 1));
    geo.setAttribute('aStart', new THREE.BufferAttribute(aStart, 3));
    geo.setAttribute('aEnd', new THREE.BufferAttribute(aEnd, 3));
    const mat = new THREE.ShaderMaterial({
      uniforms: {
        uTime, uMode: { value: mode }, uColor: { value: cyan }, uOpacity: { value: 0.55 },
        uRx: { value: R.rx }, uRz: { value: R.rz }, uY: { value: R.y },
      },
      vertexShader: CHEV_VERT, fragmentShader: CHEV_FRAG,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    });
    const pts = new THREE.Points(geo, mat);
    pts.frustumCulled = false;
    pts.renderOrder = 17;
    group.add(pts);
  }
  chevSystem(0, 28, (i, a) => {
    a.aOffset[i] = (i + 0.5) / 28;
    a.aSpeed[i] = T.flow.ringSpeed;
    a.aSize[i] = 1.5;
  });
  const channels = [...structure.beams, structure.core];
  chevSystem(1, channels.length * 5, (i, a) => {
    const b = channels[Math.floor(i / 5)];
    a.aOffset[i] = (i % 5) / 5;
    a.aSpeed[i] = 0.05 * (b.dir >= 0 ? 1 : -1);
    a.aSize[i] = 1.1;
    a.aDir[i] = b.dir >= 0 ? 1 : -1;
    a.aStart[i * 3] = b.x + b.half + 0.16; a.aStart[i * 3 + 1] = b.y0 + 1; a.aStart[i * 3 + 2] = b.z + b.half + 0.16;
    a.aEnd[i * 3] = b.x + b.half + 0.16; a.aEnd[i * 3 + 1] = b.y1 - 1; a.aEnd[i * 3 + 2] = b.z + b.half + 0.16;
  });

  // ---------- 3. 地平线排线盘 ----------
  const diskMat = new THREE.ShaderMaterial({
    uniforms: { uTime, uColor: { value: cyan } },
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    vertexShader: /* glsl */`
      varying vec2 vUv;
      void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
    `,
    fragmentShader: /* glsl */`
      uniform float uTime;
      uniform vec3 uColor;
      varying vec2 vUv;
      void main() {
        vec2 p = vUv * 2.0 - 1.0;
        float r = length(p);
        float ang = atan(p.y, p.x);
        float rr = fract(r * 9.0);   // 静态排线: 不做径向扩张
        float ring = smoothstep(0.12, 0.0, abs(rr - 0.5));
        float sa = fract(ang / 6.2831853 - uTime * 0.015);
        float sweep = smoothstep(0.35, 0.0, sa);
        float a = (ring * 0.5 + sweep * 0.35)
                * smoothstep(1.0, 0.85, r) * smoothstep(0.05, 0.2, r) * 0.10;
        gl_FragColor = vec4(uColor, a);
      }
    `,
  });
  const disk = new THREE.Mesh(new THREE.CircleGeometry(1, 72), diskMat);
  disk.rotation.x = -Math.PI / 2;
  disk.scale.set(R.rx, R.rz, 1);
  disk.position.y = R.y - 0.1;
  disk.renderOrder = 5;
  group.add(disk);

  // ---------- 3b. 浮尘: 光路中的微尘, CG 空气感 ----------
  const DUST = 420;
  const dPos = new Float32Array(DUST * 3);
  const dSeed = new Float32Array(DUST);
  for (let i = 0; i < DUST; i++) {
    dPos[i * 3] = (Math.random() - 0.5) * 68;
    dPos[i * 3 + 1] = -20 + Math.random() * 52;
    dPos[i * 3 + 2] = (Math.random() - 0.5) * 68;
    dSeed[i] = Math.random() * 100;
  }
  const dustGeo = new THREE.BufferGeometry();
  dustGeo.setAttribute('position', new THREE.BufferAttribute(dPos, 3));
  dustGeo.setAttribute('aSeed', new THREE.BufferAttribute(dSeed, 1));
  const dustMat = new THREE.ShaderMaterial({
    uniforms: { uTime },
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */`
      attribute float aSeed;
      uniform float uTime;
      varying float vFade;
      void main() {
        vec3 p = position + vec3(
          sin(uTime * 0.11 + aSeed * 7.0),
          sin(uTime * 0.07 + aSeed * 3.0),
          cos(uTime * 0.09 + aSeed * 5.0)) * 1.2;
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = clamp((0.05 + 0.05 * fract(aSeed)) * (300.0 / max(-mv.z, 1.0)), 0.6, 2.4);
        vFade = 0.5 + 0.5 * sin(uTime * 0.5 + aSeed * 20.0);
      }
    `,
    fragmentShader: /* glsl */`
      varying float vFade;
      void main() {
        float d = length(gl_PointCoord - 0.5);
        float a = (1.0 - smoothstep(0.1, 0.5, d)) * vFade * 0.16;
        gl_FragColor = vec4(vec3(0.62, 0.75, 0.82), a);
      }
    `,
  });
  const dust = new THREE.Points(dustGeo, dustMat);
  dust.frustumCulled = false;
  group.add(dust);

  // ---------- 4. 柱侧虚线轨迹 ----------
  const dashUp = { value: 0 }, dashDown = { value: 0 };
  for (const b of channels) {
    const geo = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([
      b.x + b.half + 0.12, b.y0 + 0.5, b.z + b.half + 0.12,
      b.x + b.half + 0.12, b.y1 - 0.5, b.z + b.half + 0.12,
    ], 3));
    const mat = new THREE.LineDashedMaterial({
      color: cyan, transparent: true, opacity: 0.28,
      dashSize: 0.5, gapSize: 0.4, depthWrite: false,
    });
    const off = b.dir >= 0 ? dashUp : dashDown;
    mat.onBeforeCompile = (s) => {
      s.uniforms.uDashOffset = off;
      s.fragmentShader = 'uniform float uDashOffset;\n' +
        s.fragmentShader.replace('mod( vLineDistance, totalSize )', 'mod( vLineDistance + uDashOffset, totalSize )');
    };
    const line = new THREE.LineSegments(geo, mat);
    line.computeLineDistances();
    group.add(line);
  }

  // ---------- 7. 同步提升层 (滑模意象: 自下限滑升至上限) + 线框孪生 ----------
  const yBot = Math.min(...structure.beams.map((b) => b.y0), structure.core.y0);
  const yTop = Math.max(...structure.beams.map((b) => b.y1), structure.core.y1);
  const lh = 12.5;
  const liftPts = [];
  const corners = [[-lh, -lh], [lh, -lh], [lh, lh], [-lh, lh]];
  for (let i = 0; i < 4; i++) {
    const a = corners[i], b = corners[(i + 1) % 4];
    liftPts.push(a[0], 0, a[1], b[0], 0, b[1]);
    liftPts.push(a[0], -0.5, a[1], a[0], 0.5, a[1]);   // 角部竖 tick
  }
  const liftGeo = new THREE.BufferGeometry();
  liftGeo.setAttribute('position', new THREE.Float32BufferAttribute(liftPts, 3));
  const liftMat = new THREE.LineBasicMaterial({
    color: cyan, transparent: true, opacity: 0, depthWrite: false,
  });
  const lift = new THREE.LineSegments(liftGeo, liftMat);
  lift.visible = false;
  group.add(lift);
  let liftStart = -10, nextLift = 8;
  const LIFT_DUR = 7;

  const twinMat = new THREE.LineBasicMaterial({
    color: cyan, transparent: true, opacity: 0, depthWrite: false,
  });
  const twin = new THREE.Group();
  structure.group.traverse((o) => {
    if (!o.isMesh) return;
    const w = new THREE.LineSegments(new THREE.WireframeGeometry(o.geometry), twinMat);
    w.position.copy(o.position);
    w.quaternion.copy(o.quaternion);
    w.scale.copy(o.scale).multiplyScalar(1.003);
    twin.add(w);
  });
  group.add(twin);

  // ---------- 8. 你 / 我 双光点 ----------
  const f = structure.frames[0];
  const c = f.c, side = 2 * c, P = 4 * side, ly = f.topY + 0.35;
  function rectPoint(s, out) {
    const k = Math.floor(s / side) % 4, u = s % side;
    if (k === 0) out.set(-c + u, ly, -c);
    else if (k === 1) out.set(c, ly, -c + u);
    else if (k === 2) out.set(c - u, ly, c);
    else out.set(-c, ly, c - u);
    return out;
  }
  const glowTex = makeGlowTexture();
  function walker(label) {
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({
      map: glowTex, color: warm, transparent: true, depthWrite: false,
      blending: THREE.AdditiveBlending, opacity: 0.95,
    }));
    sprite.scale.set(1.5, 1.5, 1);
    const tag = makeTagSprite(label, warm, false, 72);
    tag.sprite.scale.set(0.9, 0.9, 1);
    tag.sprite.material.opacity = 0.8;
    group.add(sprite, tag.sprite);
    const TR = 30;
    const hist = Array.from({ length: TR }, () => new THREE.Vector3(0, ly, 0));
    const pos = new Float32Array(TR * 3);
    const fade = new Float32Array(TR);
    for (let i = 0; i < TR; i++) fade[i] = i / TR;
    const tg = new THREE.BufferGeometry();
    tg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    tg.setAttribute('aFade', new THREE.BufferAttribute(fade, 1));
    const tm = new THREE.ShaderMaterial({
      uniforms: { uColor: { value: warm } },
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: /* glsl */`
        attribute float aFade;
        varying float vFade;
        void main() {
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_Position = projectionMatrix * mv;
          gl_PointSize = (0.3 + 0.6 * aFade) * (300.0 / max(-mv.z, 1.0));
          vFade = aFade;
        }
      `,
      fragmentShader: /* glsl */`
        uniform vec3 uColor;
        varying float vFade;
        void main() {
          float d = length(gl_PointCoord - 0.5);
          float a = (1.0 - smoothstep(0.1, 0.5, d)) * vFade * 0.45;
          gl_FragColor = vec4(uColor, a);
        }
      `,
    });
    const trail = new THREE.Points(tg, tm);
    trail.frustumCulled = false;
    group.add(trail);
    return { sprite, tag: tag.sprite, hist, pos, geo: tg };
  }
  const you = walker('你');
  const me = walker('我');
  const py = new THREE.Vector3(), pm = new THREE.Vector3();

  const phrases = T.flow.warmText.split('·').map((s) => s.trim()).filter(Boolean);
  let phraseIdx = 0, lastMeet = -10;
  const sentences = [];

  function update(t) {
    uTime.value = t;
    dashUp.value = -t * 1.5;
    dashDown.value = t * 1.5;

    // 同步提升层: 下限 → 上限
    if (t >= nextLift) { liftStart = t; nextLift = t + 16; }
    const k = (t - liftStart) / LIFT_DUR;
    if (k >= 0 && k < 1) {
      const y = yBot + (yTop - yBot) * k;
      flow.wave.uLiftY.value = y;
      flow.wave.uWaveA.value = Math.sin(Math.PI * k);
      lift.visible = true;
      lift.position.y = y;
      liftMat.opacity = Math.sin(Math.PI * k) * 0.55;
    } else {
      flow.wave.uLiftY.value = -100;
      flow.wave.uWaveA.value = 0;
      lift.visible = false;
    }

    // 线框孪生闪现
    const u = ((t - 12) % 26) / 2.6;
    twinMat.opacity = (u >= 0 && u < 1) ? Math.sin(Math.PI * u) * 0.3 : 0;

    // 你 / 我
    rectPoint((t * 2.4) % P, py);
    rectPoint((P / 2 - (t * 2.0) % P + P) % P, pm);
    you.sprite.position.copy(py);
    you.tag.position.set(py.x, py.y + 1.0, py.z);
    me.sprite.position.copy(pm);
    me.tag.position.set(pm.x, pm.y + 1.0, pm.z);
    for (const w of [you, me]) {
      w.hist.pop();
      w.hist.unshift(w.sprite.position.clone());
      for (let i = 0; i < w.hist.length; i++) {
        w.pos[i * 3] = w.hist[i].x; w.pos[i * 3 + 1] = w.hist[i].y; w.pos[i * 3 + 2] = w.hist[i].z;
      }
      w.geo.attributes.position.needsUpdate = true;
    }
    if (py.distanceTo(pm) < 1.1 && t - lastMeet > 7) {
      lastMeet = t;
      liftStart = t; nextLift = t + 16;
      const mid = py.clone().add(pm).multiplyScalar(0.5);
      const s = makeTagSprite(phrases[phraseIdx++ % phrases.length], warm, false, 64);
      s.sprite.position.set(mid.x, mid.y + 1.8, mid.z);
      s.sprite.scale.multiplyScalar(1.25);
      group.add(s.sprite);
      sentences.push({ sprite: s.sprite, born: t });
    }
    for (let i = sentences.length - 1; i >= 0; i--) {
      const age = t - sentences[i].born;
      if (age > 4.5) {
        group.remove(sentences[i].sprite);
        sentences[i].sprite.material.map.dispose();
        sentences[i].sprite.material.dispose();
        sentences.splice(i, 1);
      } else {
        sentences[i].sprite.material.opacity = Math.sin(Math.PI * (age / 4.5)) * 0.95;
      }
    }
  }

  return { group, update };
}

function makeGlowTexture() {
  const cv = document.createElement('canvas');
  cv.width = cv.height = 128;
  const g = cv.getContext('2d');
  const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.25, 'rgba(255,220,170,0.8)');
  grad.addColorStop(1, 'rgba(255,200,140,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
