import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { createOcean } from './shaders/ocean.js';
import { createSky } from './shaders/sky.js';
import { createComposer } from './scene/postprocessing.js';
import { createDebris } from './scene/debris.js';
import { createReflection } from './scene/reflection.js';
import { createDepth } from './scene/depth.js';
import { createConcreteMaps, createVolumetricShafts } from './scene/cinematic.js';
import { createMotif } from './scene/motif.js';
import { THEME } from './theme.js';

/**
 * 通用主循环 (共享底座 v2)
 * 4 个项目共用本文件, 全部差异由 theme.js / motif.js / model-spec.json 驱动:
 *   Blender(bpy) 或 Node 生成器 -> public/models/*.glb -> GLTFLoader -> 场景
 */
const T = THEME;
const container = document.getElementById('app');

// ------------------------------------------------------------
// 渲染器 / 场景 / 相机
// ------------------------------------------------------------
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.toneMapping = THREE.AgXToneMapping;        // AgX 高光滚降, CG 电影感
renderer.toneMappingExposure = 1.0;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
container.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.fog = new THREE.FogExp2(T.fog.color, T.fog.density);

const camera = new THREE.PerspectiveCamera(T.camera.fov, window.innerWidth / window.innerHeight, 0.1, 1000);
const DEFAULT_CAM = new THREE.Vector3(...T.camera.position);
const DEFAULT_TARGET = new THREE.Vector3(...T.camera.target);
const INTRO_FROM = new THREE.Vector3(...T.camera.introFrom);
const INTRO_TARGET = new THREE.Vector3(...T.camera.introTarget);
camera.position.copy(DEFAULT_CAM);

const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.dampingFactor = 0.05;
controls.target.copy(DEFAULT_TARGET);
controls.minDistance = T.camera.minDistance;
controls.maxDistance = T.camera.maxDistance;
controls.maxPolarAngle = Math.PI * 0.52;
controls.autoRotate = false;

const introStart = performance.now();
let introActive = true;

const sunDirection = new THREE.Vector3(...T.sunDirection).normalize();

// ------------------------------------------------------------
// 天空 + IBL (PMREM 烘焙天穹)
// ------------------------------------------------------------
// 主题可关闭天空穹顶 (棚拍模式由 motif 提供背景与环境反射)
const sky = (T.sky && T.sky.enabled === false) ? null : createSky(sunDirection, T.sky);
if (sky) {
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envScene = new THREE.Scene();
  envScene.add(sky.mesh);
  // 天空球半径 900, far 必须抬到 1000, 否则被裁掉烘焙成全黑
  scene.environment = pmrem.fromScene(envScene, 0.04, 0.1, 1000).texture;
  scene.environmentIntensity = T.environmentIntensity;
  pmrem.dispose();
  scene.add(sky.mesh);
}

// ------------------------------------------------------------
// 海面 + 通用脉动 uniform
// ------------------------------------------------------------
const pulseUniform = { value: 0 };
const ocean = (T.ocean && T.ocean.enabled === false) ? null : createOcean(sunDirection, pulseUniform, {
  ...T.ocean,
  focusPos: T.focusPosition,
});
if (ocean) {
  ocean.mesh.renderOrder = 10;
  scene.add(ocean.mesh);
}

const concreteMaps = createConcreteMaps();
const debris = createDebris(scene, concreteMaps, T.debris);
const depth = createDepth(scene, T.depth || {});

// 平面倒影: 镜像相机渲染水上场景 -> 纹理, 由海面 shader 采样
const reflection = ocean ? createReflection(renderer, scene, camera) : null;
if (ocean) ocean.uniforms.uReflection.value = reflection.target.texture;

// ------------------------------------------------------------
// 光照
// ------------------------------------------------------------
const sunLight = new THREE.DirectionalLight(T.lights.sun.color, T.lights.sun.intensity);
sunLight.position.copy(sunDirection).multiplyScalar(60);
sunLight.castShadow = true;
sunLight.shadow.mapSize.set(2048, 2048);
sunLight.shadow.camera.near = 1;
sunLight.shadow.camera.far = 200;
const d = 30;
sunLight.shadow.camera.left = -d;
sunLight.shadow.camera.right = d;
sunLight.shadow.camera.top = d;
sunLight.shadow.camera.bottom = -d;
sunLight.shadow.bias = -0.0001;
sunLight.shadow.normalBias = 0.02;
sunLight.shadow.radius = 3;
scene.add(sunLight);

scene.add(new THREE.HemisphereLight(T.lights.hemi.sky, T.lights.hemi.ground, T.lights.hemi.intensity));

const rimLight = new THREE.DirectionalLight(T.lights.rim.color, T.lights.rim.intensity);
rimLight.position.set(0.65, 0.42, 0.62).multiplyScalar(60);
scene.add(rimLight);

const shafts = createVolumetricShafts(scene, sunDirection, {
  color: T.shafts.color,
  intensity: T.shafts.intensity,
});
shafts.group.visible = T.shafts.enabled;

const focusLight = new THREE.PointLight(T.lights.focus.color, 0, T.lights.focus.distance, 2);
focusLight.position.set(T.focusPosition[0], -0.3, T.focusPosition[2]);
scene.add(focusLight);

// ------------------------------------------------------------
// 主题特效层
// ------------------------------------------------------------
const motif = createMotif(scene, { THREE, concreteMaps, ocean, sunDirection, theme: T, scene, renderer, camera, controls, depth });

// ------------------------------------------------------------
// 加载 Blender / Node 生成的 GLB
// ------------------------------------------------------------
const loader = new GLTFLoader();
window.__diag = { project: T.id, models: {}, expected: T.models.length };

function hideLoading() {
  const el = document.getElementById('loading');
  if (!el) return;
  el.style.opacity = '0';
  setTimeout(() => el.remove(), 1000);
}

const manager = new THREE.LoadingManager();
manager.onLoad = hideLoading;
setTimeout(hideLoading, 6000);   // 兜底: 加载异常时不让遮罩永久盖住
loader.manager = manager;

for (const m of T.models) {
  loader.load(m.url, (gltf) => {
    window.__diag.models[m.name] = true;
    const group = gltf.scene;
    group.traverse((o) => {
      if (!o.isMesh) return;
      o.castShadow = true;
      o.receiveShadow = true;
      if (m.material === 'concrete' && o.material) {
        // 程序化法线 + 粗糙度贴图, 打破纯色塑料感; 棱边由 IBL 产生微反射
        o.material.roughness = 0.72;
        o.material.metalness = 0.05;
        o.material.envMapIntensity = 0.9;
        o.material.normalMap = concreteMaps.normalMap;
        o.material.normalScale = new THREE.Vector2(0.35, 0.35);
        o.material.roughnessMap = concreteMaps.roughnessMap;
      }
    });
    scene.add(group);
    if (motif.onModel) motif.onModel(m.name, group);
  }, undefined, (err) => {
    console.error('GLB load failed: ' + m.url, err);
    window.__diag.models[m.name] = 'ERROR';
  });
}

// ------------------------------------------------------------
// 后处理
// ------------------------------------------------------------
const { composer, bloom, bokeh, gradePass } = createComposer(renderer, scene, camera, T.post);

// ------------------------------------------------------------
// 动画循环
// ------------------------------------------------------------
const clock = new THREE.Clock();
const focusVec = new THREE.Vector3(...T.focusPosition);

function animate() {
  requestAnimationFrame(animate);
  // 先 getDelta() 再读 elapsedTime, 否则 dt≈0
  const dt = clock.getDelta();
  const t = clock.elapsedTime;

  if (sky) sky.uniforms.uTime.value = t;
  if (ocean) ocean.uniforms.uTime.value = t;
  gradePass.uniforms.uTime.value = t;
  debris.update(t);
  depth.update(t);

  // 开场镜头: 3 秒缓入推进, 之后交还用户
  if (introActive && !motif.busy) {
    const k = Math.min((performance.now() - introStart) / 3000, 1);
    const e = k * k * (3 - 2 * k);
    camera.position.lerpVectors(INTRO_FROM, DEFAULT_CAM, e);
    controls.target.lerpVectors(INTRO_TARGET, DEFAULT_TARGET, e);
    if (k >= 1) introActive = false;
  }

  const pulse = motif.update(t, dt);
  pulseUniform.value = pulse;
  window.__pulse = pulse;                       // 供视觉 QA 读取
  focusLight.intensity = T.lights.focus.base + pulse * T.lights.focus.gain;

  controls.update();
  shafts.update(t, camera);

  // 景深焦点始终锁在主题焦点
  bokeh.uniforms.focus.value = camera.position.distanceTo(focusVec);

  // 天球跟随相机, 避免拉远后超出 far 被裁出黑球
  if (sky) sky.mesh.position.copy(camera.position);

  // 先渲染倒影纹理: 隐藏海面自身 / 水下元素 / 主题水下元素
  if (reflection) {
    reflection.update([
      ocean.mesh,
      ...(motif.hidden || []),
      shafts.group,
      ...depth.hidden,
    ]);
    ocean.uniforms.uReflectionMatrix.value.copy(reflection.textureMatrix);
  }

  composer.render();
}
animate();

// ------------------------------------------------------------
// 自适应
// ------------------------------------------------------------
window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
  composer.setSize(window.innerWidth, window.innerHeight);
  if (reflection) reflection.resize(window.innerWidth, window.innerHeight);
});
