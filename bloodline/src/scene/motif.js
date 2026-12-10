import * as THREE from 'three';
import spec from '../../model-spec.json';

/**
 * 《血脉》主题特效层 —— 按手稿重建版
 *  1. 血液流动 GPU 粒子: 读取 model-spec 里的 curve (有机平滑血管),
 *     用与生成器一致的均匀 Catmull-Rom 采样 + 弧长重采样, 沿血管稀疏流动。
 *     血管从心脏沿四臂发散分叉, 并向下贯穿承台、沿 4 根桩基垂流到柱尖。
 *  2. 中心心脏的柔和红色光晕 (additive sprite)。
 *  3. 心跳脉冲: 尖峰主波 + 小回波, 返回 0..1 驱动海面涟漪与焦点光。
 *  4. onModel('vessels'): 血管随 pulse 脉动自发光;
 *     onModel('frame'): 混凝土加极淡暖红内透, 轮廓保持清晰。
 *
 * 接口: { hidden: Object3D[], onModel(name, group), update(t, dt) -> pulse }
 */
export function createMotif(scene, ctx) {
  const group = new THREE.Group();
  group.name = 'BloodlineMotif';
  scene.add(group);

  const vesselModel = spec.models.find((m) => m.file.indexOf('vessels') >= 0);
  const heartPart = vesselModel.parts.find((p) => p.type === 'sphere');
  const heartPos = heartPart
    ? new THREE.Vector3(heartPart.pos[0], heartPart.pos[1], heartPart.pos[2])
    : new THREE.Vector3(0, 18, 0);

  // ---------- 1. 平滑血管 -> 弧长重采样 -> 稀疏血流光点 ----------
  // 与 scripts/build-models.mjs / blender/build.py 相同的均匀 Catmull-Rom (tension .5)
  function catmullRom(ctrl, perSeg = 8) {
    const n = ctrl.length, out = [];
    const P = (i) => ctrl[Math.max(0, Math.min(n - 1, i))];
    for (let i = 0; i < n - 1; i++) {
      const p0 = P(i - 1), p1 = P(i), p2 = P(i + 1), p3 = P(i + 2);
      for (let s = 0; s < perSeg; s++) {
        const t = s / perSeg, t2 = t * t, t3 = t2 * t;
        out.push(new THREE.Vector3(
          0.5 * (2 * p1[0] + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
          0.5 * (2 * p1[1] + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3),
          0.5 * (2 * p1[2] + (-p0[2] + p2[2]) * t + (2 * p0[2] - 5 * p1[2] + 4 * p2[2] - p3[2]) * t2 + (-p0[2] + 3 * p1[2] - 3 * p2[2] + p3[2]) * t3)
        ));
      }
    }
    out.push(new THREE.Vector3(...ctrl[n - 1]));
    return out;
  }

  // 按弧长把密集采样点抽稀成间距均匀的折线节点, 避免采样点过密导致粒子爆炸
  function resample(dense, spacing = 1.15) {
    const out = [dense[0].clone()];
    let acc = 0;
    for (let i = 1; i < dense.length; i++) {
      const d = dense[i].distanceTo(dense[i - 1]);
      acc += d;
      if (acc >= spacing) {
        out.push(dense[i].clone());
        acc = 0;
      }
    }
    const last = dense[dense.length - 1];
    if (out[out.length - 1].distanceTo(last) > spacing * 0.35) out.push(last.clone());
    return out;
  }

  const WORLD_SPEED = 3.2;
  const CAM_SIDE = new THREE.Vector3(0.28, 0.18, 0.34);   // 朝相机侧微偏移, 让光点露出管壁但受深度遮挡
  let rngState = 20261209;
  const rand = () => {
    rngState = (rngState * 16807) % 2147483647;
    return (rngState - 1) / 2147483646;
  };

  const aStart = [], aEnd = [], aOffset = [], aSpeed = [], aSeed = [], aWarm = [];
  for (const part of vesselModel.parts) {
    if (part.type !== 'curve' || !part.points || part.points.length < 2) continue;
    const nodes = resample(catmullRom(part.points, 8), 1.15);
    const lens = [];
    for (let i = 0; i < nodes.length - 1; i++) lens.push(Math.max(0.001, nodes[i].distanceTo(nodes[i + 1])));
    const total = lens.reduce((a, b) => a + b, 0) || 1;
    let acc = 0;
    for (let i = 0; i < lens.length; i++) {
      const segLen = lens[i];
      const count = segLen > 2.1 ? 2 : 1;
      const s0 = acc / total;
      for (let j = 0; j < count; j++) {
        aStart.push(nodes[i].x + CAM_SIDE.x, nodes[i].y + CAM_SIDE.y, nodes[i].z + CAM_SIDE.z);
        aEnd.push(nodes[i + 1].x + CAM_SIDE.x, nodes[i + 1].y + CAM_SIDE.y, nodes[i + 1].z + CAM_SIDE.z);
        aOffset.push((j + rand() * 0.5) / count + s0 * 0.85);
        aSpeed.push((WORLD_SPEED / segLen) * (0.9 + rand() * 0.2));
        aSeed.push(rand() * 100);
        aWarm.push(rand() < 0.16 ? 1 : 0);
      }
      acc += segLen;
    }
  }

  const N = aOffset.length;
  const bloodGeo = new THREE.BufferGeometry();
  bloodGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 3), 3));
  bloodGeo.setAttribute('aStart', new THREE.BufferAttribute(new Float32Array(aStart), 3));
  bloodGeo.setAttribute('aEnd',   new THREE.BufferAttribute(new Float32Array(aEnd), 3));
  bloodGeo.setAttribute('aOffset', new THREE.BufferAttribute(new Float32Array(aOffset), 1));
  bloodGeo.setAttribute('aSpeed',  new THREE.BufferAttribute(new Float32Array(aSpeed), 1));
  bloodGeo.setAttribute('aSeed',   new THREE.BufferAttribute(new Float32Array(aSeed), 1));
  bloodGeo.setAttribute('aWarm',   new THREE.BufferAttribute(new Float32Array(aWarm), 1));

  const bloodMat = new THREE.ShaderMaterial({
    uniforms: {
      uTime:      { value: 0 },
      uPulse:     { value: 0 },
      uIntensity: { value: 0.52 },
    },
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
      uniform float uIntensity;
      varying float vFade;
      varying float vWarm;
      void main() {
        float t = fract(aOffset + uTime * aSpeed);
        vec3 p = mix(aStart, aEnd, t);
        p += vec3(sin(uTime * 2.3 + aSeed), cos(uTime * 1.9 + aSeed * 1.3),
                  sin(uTime * 1.6 + aSeed * 2.1)) * 0.07;
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mv;
        float along = sin(t * 3.14159265);
        float beat = 0.72 + 0.62 * uPulse;
        gl_PointSize = min((1.5 + 2.0 * along) * beat * (300.0 / max(-mv.z, 1.0)), 10.0);
        vFade = along * uIntensity * beat;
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
        vec3 blood = vec3(1.00, 0.11, 0.06);
        vec3 gold  = vec3(1.00, 0.63, 0.24);
        vec3 col = mix(blood, gold, vWarm);
        float alpha = (core * 0.95 + halo * 0.20) * vFade;
        if (alpha < 0.003) discard;
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });
  const bloodPoints = new THREE.Points(bloodGeo, bloodMat);
  bloodPoints.frustumCulled = false;
  bloodPoints.renderOrder = 20;
  group.add(bloodPoints);

  // ---------- 2. 心脏光晕 ----------
  const glowMat = new THREE.SpriteMaterial({
    map: makeGlowTexture(),
    color: 0xff3a1a,
    transparent: true, blending: THREE.AdditiveBlending,
    depthWrite: false, depthTest: true, opacity: 0.30,
  });
  const glow = new THREE.Sprite(glowMat);
  glow.position.copy(heartPos);
  glow.scale.set(7, 7, 1);
  glow.renderOrder = 16;
  group.add(glow);

  // ---------- 3. 模型钩子 ----------
  const vesselMats = [];
  let vesselGroup = null;

  function onModel(name, modelGroup) {
    if (name === 'vessels') {
      vesselGroup = modelGroup;
      vesselMats.length = 0;
      modelGroup.traverse((o) => {
        if (!o.isMesh || !o.material) return;
        o.castShadow = false;
        o.receiveShadow = false;
        const m = o.material;
        if (m.emissive && vesselMats.indexOf(m) < 0) vesselMats.push(m);
        o.renderOrder = 3;
      });
    } else if (name === 'frame') {
      modelGroup.traverse((o) => {
        if (!o.isMesh || !o.material) return;
        const m = o.material;
        m.emissive = new THREE.Color(0x2a0806);
        m.emissiveIntensity = 0.40;
        m.envMapIntensity = 1.45;
        m.needsUpdate = true;
      });
    }
  }

  // ---------- 4. 心跳脉冲 ----------
  function heartbeat(t) {
    const main = Math.pow(Math.max(0, Math.sin(t * 2.2)), 6);
    const echo = 0.24 * Math.pow(Math.max(0, Math.sin(t * 2.2 - 0.8)), 14);
    return Math.max(0, Math.min(1, 0.26 + 0.62 * main + echo));
  }

  function update(t, dt) {
    const pulse = heartbeat(t);
    bloodMat.uniforms.uTime.value = t;
    bloodMat.uniforms.uPulse.value = pulse;
    for (const m of vesselMats) m.emissiveIntensity = 0.30 + 0.95 * pulse;
    glowMat.opacity = 0.16 + 0.30 * pulse;
    const s = 6 + 3 * pulse;
    glow.scale.set(s, s, 1);
    if (vesselGroup) {
      const k = 1 + 0.010 * pulse;
      vesselGroup.scale.set(k, k, k);
    }
    return pulse;
  }

  return { hidden: [], onModel, update };
}

function makeGlowTexture() {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 256;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(128, 128, 0, 128, 128, 128);
  grad.addColorStop(0.00, 'rgba(255,150,110,0.95)');
  grad.addColorStop(0.16, 'rgba(255,58,26,0.55)');
  grad.addColorStop(0.45, 'rgba(200,18,10,0.16)');
  grad.addColorStop(1.00, 'rgba(120,0,0,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 256, 256);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
