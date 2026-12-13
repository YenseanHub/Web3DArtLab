import * as THREE from 'three';
import { SCENE_BY_NAME, sceneTexture } from './scenes.js';

/**
 * 《镜面一·映射》主题特效层 —— 纯净镜面版
 *
 * 手稿: 「主体结构是一个多边形镜面效果的体块」「外围都是对外的一面,
 * 内部才是真实的写照」「相机切换」「环境贴图」「镜面效果、反应人生百态」。
 * 用户 2026-12-12 指定: 外部不要突出物 / 表面线条 / 表面人影 ——
 * 外壳就是一块纯净镜面水平五边形棱柱; 真实的人只留在内部暖色空间。
 *
 *  1. mirror_body 为半透单向镜: CubeCamera 实时环境反射 + 透见内部,
 *     表面印外部「光鲜」场景, 透见内部「心酸」场景 —— 同视角反差。
 *  2. 内壳中空 + 暖光 + 每面一幅内部场景 = 不为人知的一面。
 *  3. 「相机切换」: 右下按钮在外部轴测与内部写照之间平滑过渡 (含 fov)。
 *
 * 接口: { update(t, dt) -> pulse, hidden, onModel(name, group), busy }
 */
export function createMotif(scene, ctx) {
  const { renderer, camera, controls, theme, depth } = ctx;
  const group = new THREE.Group();
  group.name = 'ReflectionMotif';
  scene.add(group);

  // ---------- 1. 双面叙事场景 (外光鲜 / 内心酸) ----------
  const sceneMat = new THREE.MeshBasicMaterial({
    transparent: true, depthWrite: false, side: THREE.FrontSide,
    color: 0xffffff, opacity: 0.95, blending: THREE.NormalBlending,
  });

  const figures = [];
  const cubeHidden = [];
  // 立方环境烘焙时额外隐藏飘雪等近场粒子, 避免镜面映出巨大光斑
  const ambientHidden = (depth && depth.hidden) || [];
  let mirrorBody = null;

  // ---------- 2. CubeCamera 实时环境反射 (手稿「环境贴图」) ----------
  let cubeCam = null;
  if (renderer) {
    const cubeRT = new THREE.WebGLCubeRenderTarget(256, {
      generateMipmaps: true,
      minFilter: THREE.LinearMipmapLinearFilter,
    });
    cubeCam = new THREE.CubeCamera(0.5, 1000, cubeRT);
    cubeCam.position.set(0, 5.1, 0);
    scene.add(cubeCam);
  }

  // ---------- 3. 棚拍环境 (无海水 / 无月光 / 无飘雪 / 无弧环) ----------
  if (theme.studio) {
    const st = theme.studio;
    scene.background = makeGradientTexture(st.top, st.bottom);
    const ground = new THREE.Mesh(
      new THREE.CircleGeometry(600, 64),
      new THREE.MeshStandardMaterial({ color: st.ground, roughness: 0.92, metalness: 0 })
    );
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    scene.add(ground);
    // 柔光箱只存在于镜面反射中 (layer 1), 主相机看不见
    for (const sb of st.softboxes) {
      const geo = sb.ring
        ? new THREE.RingGeometry(sb.inner, sb.outer, 64)
        : new THREE.PlaneGeometry(sb.size[0], sb.size[1]);
      const box = new THREE.Mesh(
        geo,
        new THREE.MeshBasicMaterial({ color: sb.color, side: THREE.DoubleSide })
      );
      if (sb.ring) {
        box.rotation.x = -Math.PI / 2;
        box.position.y = 0.06;
      } else {
        box.position.set(...sb.pos);
        box.lookAt(0, 6, 0);
      }
      box.layers.set(1);
      scene.add(box);
    }
    if (cubeCam) {
      cubeCam.children.forEach((c) => c.layers.enable(1));
      scene.environment = cubeCam.renderTarget.texture;
    }
  }

  // ---------- 4. 内部暖光 (真实的写照) ----------
  const il = theme.interior.light;
  const interiorLight = new THREE.PointLight(il.color, il.intensity, il.distance, 2);
  interiorLight.position.set(...il.pos);
  scene.add(interiorLight);

  // ---------- 5. 相机切换 (右下按钮) ----------
  const IN = theme.interior;
  const OUT = theme.camera;
  let mode = 'exterior';
  let transition = null;
  const hintEl = document.getElementById('hint');
  const btnEl = document.getElementById('cam-switch');

  function applyLimits(m) {
    if (m === 'interior') {
      controls.minDistance = IN.minDistance;
      controls.maxDistance = IN.maxDistance;
      controls.minPolarAngle = IN.minPolarAngle;
      controls.maxPolarAngle = IN.maxPolarAngle;
    } else {
      controls.minDistance = OUT.minDistance;
      controls.maxDistance = OUT.maxDistance;
      controls.minPolarAngle = 0;
      controls.maxPolarAngle = Math.PI * 0.52;
    }
  }

  function syncUi() {
    window.__mirrorView = mode;
    if (hintEl) hintEl.textContent = mode === 'interior' ? IN.hintIn : IN.hintOut;
    if (btnEl) {
      btnEl.setAttribute('aria-pressed', mode === 'interior' ? 'true' : 'false');
      btnEl.title = mode === 'interior' ? '返回外部镜面' : '进入内部写照';
    }
  }

  function toggleView() {
    if (transition) return;
    const to = mode === 'exterior' ? 'interior' : 'exterior';
    const dest = to === 'interior' ? IN : OUT;
    transition = {
      to,
      fromP: camera.position.clone(),
      fromT: controls.target.clone(),
      fromFov: camera.fov,
      toFov: to === 'interior' ? IN.fov : OUT.fov,
      toP: new THREE.Vector3(...dest.position),
      toT: new THREE.Vector3(...dest.target),
      start: performance.now(),
      dur: IN.transition * 1000,
    };
    controls.enabled = false;
  }

  if (btnEl) btnEl.addEventListener('click', toggleView);

  // ---------- 6. 模型钩子 ----------
  function onModel(name, modelGroup) {
    if (name === 'figures') {
      modelGroup.traverse((o) => {
        if (!o.isMesh || !SCENE_BY_NAME[o.name]) return;
        const m = sceneMat.clone();
        m.map = sceneTexture(SCENE_BY_NAME[o.name]);
        m.needsUpdate = true;
        o.material = m;
        o.castShadow = false;
        o.receiveShadow = false;
        o.renderOrder = o.name.indexOf('out_') === 0 ? 12 : 4;
        figures.push({ o, m, phase: figures.length * 0.9, base: m.opacity });
        cubeHidden.push(o);
      });
      window.__mirrorFigures = figures.length;
    } else if (name === 'cell') {
      modelGroup.traverse((o) => {
        if (!o.isMesh || !o.material) return;
        if (o.name === 'mirror_body') {
          mirrorBody = o;
          // 半透单向镜: 环境反射 + 透见内部真实场景
          const mirrorMat = new THREE.MeshPhysicalMaterial({
            color: 0x9fb4c8, metalness: 0.9, roughness: 0.06,
            transparent: true, opacity: 0.42, depthWrite: false,
            envMapIntensity: 1.5, clearcoat: 0.6, clearcoatRoughness: 0.1,
            side: THREE.FrontSide,
          });
          if (cubeCam) mirrorMat.envMap = cubeCam.renderTarget.texture;
          o.material = mirrorMat;
          o.renderOrder = 10;
          cubeHidden.push(o);
        } else if (o.name === 'inner_shell') {
          o.material = new THREE.MeshStandardMaterial({
            color: 0x3a2f26, roughness: 0.9, metalness: 0.05,
            emissive: 0x140d06, emissiveIntensity: 0.6, side: THREE.BackSide,
          });
          o.castShadow = false;
          cubeHidden.push(o);
        }
      });
    }
  }

  // ---------- 7. 每帧 ----------
  let frame = 0;
  function update(t, dt) {
    if (transition) {
      const k = Math.min((performance.now() - transition.start) / transition.dur, 1);
      const e = k * k * (3 - 2 * k);
      camera.position.lerpVectors(transition.fromP, transition.toP, e);
      controls.target.lerpVectors(transition.fromT, transition.toT, e);
      camera.fov = transition.fromFov + (transition.toFov - transition.fromFov) * e;
      camera.updateProjectionMatrix();
      if (k >= 1) {
        mode = transition.to;
        transition = null;
        applyLimits(mode);
        controls.enabled = true;
        syncUi();
      }
    }

    // 镜面实时环境反射: 外部视角每 2 帧烘一次立方环境
    if (cubeCam && mirrorBody && mode === 'exterior' && (frame++ % 2 === 0)) {
      const list = cubeHidden.concat(ambientHidden);
      const prev = list.map((o) => o.visible);
      for (const o of list) o.visible = false;
      cubeCam.update(renderer, scene);
      list.forEach((o, i) => { o.visible = prev[i]; });
    }

    // 内部人影呼吸
    for (const f of figures) {
      f.m.opacity = f.base * (0.86 + 0.14 * Math.sin(t * 0.6 + f.phase));
    }
    return 0.5 + 0.5 * Math.sin(t * 0.55);
  }

  syncUi();
  return {
    hidden: [],
    onModel,
    update,
    get busy() { return !!transition; },
  };
}

// 棚拍石墨渐变背景 (上深下浅, 无月轮)
function makeGradientTexture(top, bottom) {
  const c = document.createElement('canvas');
  c.width = 2; c.height = 256;
  const g = c.getContext('2d');
  const grad = g.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0, top);
  grad.addColorStop(1, bottom);
  g.fillStyle = grad;
  g.fillRect(0, 0, 2, 256);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
