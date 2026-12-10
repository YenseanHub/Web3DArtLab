import * as THREE from 'three';
import spec from '../../model-spec.json';

/**
 * 《流动的信息》主题特效层 —— 按手稿重建版
 *  1. 数字刻度 (CanvasTexture) 贴在每根削尖长柱的柱身上, 顺着柱长写 1·2·3…
 *     —— 手稿明确「柱身刻着标尺」, 不再让数字悬浮在空中。
 *  2. 数据光点沿每根柱的轴线自下而上流动 (GPU 粒子)。
 *  3. 水平大椭圆环流上不息绕行的光点 (CPU 更新, 与 GLB 环同参数)。
 *  4. pulse 输出 0..1, 驱动海面涟漪与焦点光。
 *
 * 接口: { update(t, dt) -> pulse, hidden: Object3D[], onModel(name, group) }
 */
export function createMotif(scene, ctx) {
  const group = new THREE.Group();
  group.name = 'DataFlowMotif';
  scene.add(group);

  const barsModel = spec.models.find((m) => m.file.indexOf('bars') >= 0);
  const ringModel = spec.models.find((m) => m.file.indexOf('ring') >= 0);
  const pillars = barsModel.parts.filter((p) => p.type === 'blade');

  // ---------- 1. 贴在柱身上的数字刻度 ----------
  const ticksTex = makeTickTexture();
  const tickMat = new THREE.MeshBasicMaterial({
    map: ticksTex, transparent: true, blending: THREE.AdditiveBlending,
    depthWrite: false, side: THREE.DoubleSide, opacity: 0.52,
  });
  // 每根柱贴两张互相垂直的刻度面, 任何观察角度都能读到柱身标尺
  for (const p of pillars) {
    const w = p.size[0];
    const h = p.height - p.tip - 1.2;
    const centerY = p.pos[1] - p.height / 2 + 0.6 + h / 2;
    const off = w * 0.5 + 0.06;
    const a = new THREE.Mesh(new THREE.PlaneGeometry(w * 0.82, h), tickMat);
    a.position.set(p.pos[0], centerY, p.pos[2] + off);
    a.renderOrder = 12;
    group.add(a);
    const b = new THREE.Mesh(new THREE.PlaneGeometry(w * 0.82, h), tickMat);
    b.position.set(p.pos[0] + off, centerY, p.pos[2]);
    b.rotation.y = Math.PI / 2;
    b.renderOrder = 12;
    group.add(b);
  }
  window.__motifRulers = pillars.length * 2;

  // ---------- 2. 沿柱轴流动的数据光点 ----------
  const lines = [];
  for (const p of pillars) {
    const half = p.height / 2;
    lines.push({
      start: new THREE.Vector3(p.pos[0], p.pos[1] - half + 0.8, p.pos[2]),
      end:   new THREE.Vector3(p.pos[0] + (p.tipOffset ? p.tipOffset[0] : 0), p.pos[1] + half - 0.4, p.pos[2] + (p.tipOffset ? p.tipOffset[1] : 0)),
    });
  }
  // 框架四角柱与穿心柱也纳入信息通道
  for (const p of barsModel.parts) {
    if (p.type !== 'box') continue;
    const s = p.size;
    const len = Math.max(s[0], s[1], s[2]);
    if (len < 8) continue;
    const axis = s.indexOf(len);
    const dir = new THREE.Vector3(axis === 0 ? 1 : 0, axis === 1 ? 1 : 0, axis === 2 ? 1 : 0);
    if (p.rot) dir.applyEuler(new THREE.Euler(p.rot[0], p.rot[1], p.rot[2]));
    const center = new THREE.Vector3(p.pos[0], p.pos[1], p.pos[2]);
    lines.push({
      start: center.clone().addScaledVector(dir, -len * 0.46),
      end:   center.clone().addScaledVector(dir,  len * 0.46),
    });
  }

  const PER_LINE = 30;
  const N = lines.length * PER_LINE;
  const aStart = new Float32Array(N * 3);
  const aEnd   = new Float32Array(N * 3);
  const aOffset = new Float32Array(N);
  const aSpeed  = new Float32Array(N);
  const aSeed   = new Float32Array(N);
  const aWarm   = new Float32Array(N);
  let k = 0;
  for (let li = 0; li < lines.length; li++) {
    for (let j = 0; j < PER_LINE; j++, k++) {
      aStart[k * 3] = lines[li].start.x; aStart[k * 3 + 1] = lines[li].start.y; aStart[k * 3 + 2] = lines[li].start.z;
      aEnd[k * 3]   = lines[li].end.x;   aEnd[k * 3 + 1]   = lines[li].end.y;   aEnd[k * 3 + 2]   = lines[li].end.z;
      aOffset[k] = j / PER_LINE;
      aSpeed[k]  = 0.10 + ((li * 7 + j) % 5) * 0.016;
      aSeed[k]   = (li * 13.7 + j * 2.31) % 100;
      aWarm[k]   = ((li * 3 + j) % 9 === 0) ? 1 : 0;
    }
  }
  const flowGeo = new THREE.BufferGeometry();
  flowGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 3), 3));
  flowGeo.setAttribute('aStart', new THREE.BufferAttribute(aStart, 3));
  flowGeo.setAttribute('aEnd',   new THREE.BufferAttribute(aEnd, 3));
  flowGeo.setAttribute('aOffset', new THREE.BufferAttribute(aOffset, 1));
  flowGeo.setAttribute('aSpeed',  new THREE.BufferAttribute(aSpeed, 1));
  flowGeo.setAttribute('aSeed',   new THREE.BufferAttribute(aSeed, 1));
  flowGeo.setAttribute('aWarm',   new THREE.BufferAttribute(aWarm, 1));

  const flowMat = new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uIntensity: { value: 1.15 } },
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */`
      attribute vec3 aStart;
      attribute vec3 aEnd;
      attribute float aOffset;
      attribute float aSpeed;
      attribute float aSeed;
      attribute float aWarm;
      uniform float uTime;
      uniform float uIntensity;
      varying float vFade;
      varying float vWarm;
      void main() {
        float t = fract(aOffset + uTime * aSpeed);
        vec3 p = mix(aStart, aEnd, t);
        p += vec3(sin(uTime * 2.1 + aSeed), cos(uTime * 1.7 + aSeed * 1.3),
                  sin(uTime * 1.4 + aSeed * 2.1)) * 0.11;
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mv;
        float along = sin(t * 3.14159265);
        gl_PointSize = min((1.8 + 3.4 * along) * (300.0 / max(-mv.z, 1.0)), 17.0);
        vFade = along * uIntensity;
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
        vec3 cold = vec3(0.20, 0.80, 1.00);
        vec3 warm = vec3(1.00, 0.72, 0.32);
        vec3 col = mix(cold, warm, vWarm);
        float alpha = (core * 0.95 + halo * 0.32) * vFade;
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });
  const flowPoints = new THREE.Points(flowGeo, flowMat);
  flowPoints.frustumCulled = false;
  flowPoints.renderOrder = 18;
  group.add(flowPoints);

  // ---------- 3. 水平椭圆环流上绕行的光点 ----------
  const ringPart = ringModel.parts.find((p) => p.type === 'torus') || ringModel.parts[0];
  const R = ringPart.radius;
  const ringPos = new THREE.Vector3(ringPart.pos[0], ringPart.pos[1], ringPart.pos[2]);
  const ringEuler = new THREE.Euler(ringPart.rot[0], ringPart.rot[1], ringPart.rot[2]);
  const ringScale = new THREE.Vector3(...(ringPart.scale || [1, 1, 1]));
  const COUNT = 260;
  const ringPosAttr = new Float32Array(COUNT * 3);
  const ringGeo = new THREE.BufferGeometry();
  ringGeo.setAttribute('position', new THREE.BufferAttribute(ringPosAttr, 3));
  const ringMat = new THREE.PointsMaterial({
    color: 0x8fe6ff, size: 0.5, sizeAttenuation: true,
    transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false,
  });
  const ringPoints = new THREE.Points(ringGeo, ringMat);
  ringPoints.frustumCulled = false;
  ringPoints.renderOrder = 18;
  group.add(ringPoints);

  const tmp = new THREE.Vector3();
  function updateRing(t) {
    for (let i = 0; i < COUNT; i++) {
      const a = (i / COUNT) * Math.PI * 2 + t * 0.22;
      tmp.set(Math.cos(a) * R, Math.sin(a) * R, Math.sin(a * 3.0 + t) * 0.35);
      tmp.multiply(ringScale);
      tmp.applyEuler(ringEuler).add(ringPos);
      ringPosAttr[i * 3] = tmp.x; ringPosAttr[i * 3 + 1] = tmp.y; ringPosAttr[i * 3 + 2] = tmp.z;
    }
    ringGeo.attributes.position.needsUpdate = true;
  }

  // ---------- 4. 脉动 ----------
  function update(t) {
    flowMat.uniforms.uTime.value = t;
    updateRing(t);
    const pulse = 0.5 + 0.5 * Math.sin(t * 1.35) * (0.85 + 0.15 * Math.sin(t * 0.37));
    return Math.max(0, Math.min(1, pulse));
  }

  return {
    hidden: [],
    onModel() { /* 主体材质由 main.js 的 material 策略统一处理 */ },
    update,
  };
}

function makeTickTexture() {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 1024;
  const g = c.getContext('2d');
  g.clearRect(0, 0, 256, 1024);
  g.strokeStyle = 'rgba(140, 220, 255, 0.85)';
  g.fillStyle = 'rgba(205, 242, 255, 0.95)';
  g.font = 'bold 60px monospace';
  g.textAlign = 'left';
  g.textBaseline = 'middle';
  for (let i = 1; i <= 12; i++) {
    const y = 1024 - (i / 13) * 1024;
    g.lineWidth = i % 5 === 0 ? 5 : 3;
    g.beginPath(); g.moveTo(18, y); g.lineTo(i % 5 === 0 ? 105 : 78, y); g.stroke();
    g.fillText(String(i), 120, y);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}
