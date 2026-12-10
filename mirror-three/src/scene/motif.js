import * as THREE from 'three';
import spec from '../../model-spec.json';

/**
 * 《镜面三·折射》主题特效层 —— 按手稿重建版
 *  1. 沿「一条」连续红色折线路径流动的光点: 从底部源点发射, 在多层格子间
 *     Z 字折返上升到塔顶。读取 model-spec 的 polyline, 按段生成 GPU 粒子。
 *  2. 折线拐点处少量青紫 / 暖橙色散光斑 (呼应「折线」「折射」)。
 *  3. 底部红色源点光晕, 随扫描脉冲呼吸。
 *  4. onModel('prisms'): 格内斜置镜面板换成高反射 PBR, 接住 PMREM 环境反射;
 *     onModel('rays'): 折线自发光随扫描脉动变化。
 *  5. pulse: 多个不同频率正弦叠加后取正部, 归一化 0..1。
 *
 * 接口: { hidden: Object3D[], onModel(name, group), update(t, dt) -> pulse }
 */
export function createMotif(scene, ctx) {
  const group = new THREE.Group();
  group.name = 'RefractionMotif';
  scene.add(group);

  const rayModel = spec.models.find((m) => m.file.indexOf('rays') >= 0);
  const pathPart = rayModel.parts.find((p) => p.name === 'ray_path') || rayModel.parts.find((p) => p.type === 'polyline');
  const sourcePart = rayModel.parts.find((p) => p.type === 'sphere');
  const sourcePos = sourcePart
    ? new THREE.Vector3(...sourcePart.pos)
    : new THREE.Vector3(0, 3.4, 9);

  // ---------- 1. 沿唯一折线路径流动的光点 ----------
  const WORLD_SPEED = 5.2;
  const DENSITY = 2.6;
  let rngState = 20261209;
  const rand = () => {
    rngState = (rngState * 16807) % 2147483647;
    return (rngState - 1) / 2147483646;
  };

  const aStart = [], aEnd = [], aOffset = [], aSpeed = [], aSeed = [], aWarm = [];
  for (const part of rayModel.parts) {
    if (part.type !== 'polyline' || !part.points || part.points.length < 2) continue;
    const pts = part.points.map((p) => new THREE.Vector3(p[0], p[1], p[2]));
    const lens = [];
    for (let i = 0; i < pts.length - 1; i++) lens.push(Math.max(0.001, pts[i].distanceTo(pts[i + 1])));
    const total = lens.reduce((a, b) => a + b, 0) || 1;
    let acc = 0;
    for (let i = 0; i < lens.length; i++) {
      const segLen = lens[i];
      const count = Math.max(3, Math.round(segLen * DENSITY));
      const s0 = acc / total;
      for (let j = 0; j < count; j++) {
        aStart.push(pts[i].x, pts[i].y, pts[i].z);
        aEnd.push(pts[i + 1].x, pts[i + 1].y, pts[i + 1].z);
        aOffset.push((j + rand() * 0.4) / count + s0 * 0.9);
        aSpeed.push((WORLD_SPEED / segLen) * (0.9 + rand() * 0.2));
        aSeed.push(rand() * 100);
        aWarm.push(rand() < 0.22 ? 1 : 0);
      }
      acc += segLen;
    }
  }

  const N = aOffset.length;
  const rayGeo = new THREE.BufferGeometry();
  rayGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 3), 3));
  rayGeo.setAttribute('aStart', new THREE.BufferAttribute(new Float32Array(aStart), 3));
  rayGeo.setAttribute('aEnd',   new THREE.BufferAttribute(new Float32Array(aEnd), 3));
  rayGeo.setAttribute('aOffset', new THREE.BufferAttribute(new Float32Array(aOffset), 1));
  rayGeo.setAttribute('aSpeed',  new THREE.BufferAttribute(new Float32Array(aSpeed), 1));
  rayGeo.setAttribute('aSeed',   new THREE.BufferAttribute(new Float32Array(aSeed), 1));
  rayGeo.setAttribute('aWarm',   new THREE.BufferAttribute(new Float32Array(aWarm), 1));

  const rayMat = new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uPulse: { value: 0 } },
    transparent: true, depthWrite: false, depthTest: true,
    blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */`
      attribute vec3 aStart;
      attribute vec3 aEnd;
      attribute float aOffset;
      attribute float aSpeed;
      attribute float aSeed;
      attribute float aWarm;
      uniform float uTime;
      uniform float uPulse;
      varying float vFade;
      varying float vWarm;
      void main() {
        float t = fract(aOffset + uTime * aSpeed);
        vec3 p = mix(aStart, aEnd, t);
        p += vec3(sin(uTime * 2.4 + aSeed), cos(uTime * 1.8 + aSeed * 1.4),
                  sin(uTime * 1.5 + aSeed * 2.0)) * 0.06;
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mv;
        float along = sin(t * 3.14159265);
        float beat = 0.78 + 0.5 * uPulse;
        gl_PointSize = min((1.6 + 2.6 * along) * beat * (300.0 / max(-mv.z, 1.0)), 12.0);
        vFade = along * beat;
        vWarm = aWarm;
      }
    `,
    fragmentShader: /* glsl */`
      varying float vFade;
      varying float vWarm;
      void main() {
        vec2 c = gl_PointCoord - 0.5;
        float d = length(c);
        float core = 1.0 - smoothstep(0.0, 0.16, d);
        float halo = 1.0 - smoothstep(0.10, 0.50, d);
        vec3 red = vec3(1.00, 0.13, 0.06);
        vec3 gold = vec3(1.00, 0.60, 0.22);
        vec3 col = mix(red, gold, vWarm);
        float alpha = (core * 0.95 + halo * 0.24) * vFade;
        if (alpha < 0.003) discard;
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });
  const rayPoints = new THREE.Points(rayGeo, rayMat);
  rayPoints.frustumCulled = false;
  rayPoints.renderOrder = 20;
  group.add(rayPoints);

  // ---------- 2. 折线拐点的色散小光斑 ----------
  const dispersionColors = [0x7ad7ff, 0xb98bff, 0xffc07a];
  const dispersionMats = [];
  for (let i = 1; i < pathPart.points.length - 1; i += 2) {
    const p = pathPart.points[i];
    const m = new THREE.SpriteMaterial({
      map: makeGlowTexture(), color: dispersionColors[(i / 2 | 0) % 3],
      transparent: true, blending: THREE.AdditiveBlending,
      depthWrite: false, depthTest: true, opacity: 0.34,
    });
    const s = new THREE.Sprite(m);
    s.position.set(p[0], p[1], p[2]);
    s.scale.set(2.1, 2.1, 1);
    s.renderOrder = 15;
    group.add(s);
    dispersionMats.push({ m, phase: i * 0.7 });
  }

  // ---------- 3. 底部源点光晕 ----------
  const glowMat = new THREE.SpriteMaterial({
    map: makeGlowTexture(), color: 0xff3a1a,
    transparent: true, blending: THREE.AdditiveBlending,
    depthWrite: false, depthTest: true, opacity: 0.62,
  });
  const glow = new THREE.Sprite(glowMat);
  glow.position.copy(sourcePos);
  glow.scale.set(6, 6, 1);
  glow.renderOrder = 16;
  group.add(glow);

  // ---------- 4. 模型钩子 ----------
  const rayMats = [];

  function onModel(name, modelGroup) {
    if (name === 'rays') {
      rayMats.length = 0;
      modelGroup.traverse((o) => {
        if (!o.isMesh || !o.material) return;
        o.castShadow = false;
        o.receiveShadow = false;
        const m = o.material;
        if (m.emissive && rayMats.indexOf(m) < 0) rayMats.push(m);
        o.renderOrder = 3;
      });
    } else if (name === 'prisms') {
      modelGroup.traverse((o) => {
        if (!o.isMesh || !o.material) return;
        // 格内斜置镜面板: 换成高反射 PBR, 接住 scene.environment 的 PMREM 反射
        if (o.name.indexOf('pane_') === 0) {
          o.material = new THREE.MeshPhysicalMaterial({
            color: 0x9fb8d0, metalness: 0.62, roughness: 0.09,
            envMapIntensity: 1.7, transmission: 0.55, thickness: 0.9,
            ior: 1.45, side: THREE.DoubleSide,
          });
          o.castShadow = false;
        }
      });
    }
  }

  // ---------- 5. 扫描脉冲 ----------
  function scanPulse(t) {
    const v = 0.55 * Math.sin(0.77 * t) + 0.30 * Math.sin(1.63 * t) + 0.15 * Math.sin(2.91 * t);
    return Math.max(0, Math.min(1, 0.42 + v * 0.72));
  }

  function update(t, dt) {
    const pulse = scanPulse(t);
    rayMat.uniforms.uTime.value = t;
    rayMat.uniforms.uPulse.value = pulse;
    for (const m of rayMats) m.emissiveIntensity = 0.35 + 0.75 * pulse;
    for (const d of dispersionMats) d.m.opacity = 0.18 + 0.24 * (0.5 + 0.5 * Math.sin(t * 1.4 + d.phase));
    glowMat.opacity = 0.42 + 0.34 * pulse;
    const s = 5 + 3 * pulse;
    glow.scale.set(s, s, 1);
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
