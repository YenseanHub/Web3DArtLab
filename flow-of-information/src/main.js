import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { createComposer } from './scene/postprocessing.js';
import { createStructure } from './scene/structure.js';
import { createFlow } from './scene/flow.js';
import { createAnnotations } from './scene/annotations.js';
import { createAmbience } from './scene/ambience.js';
import { createRebar } from './scene/rebar.js';
import { createPick } from './scene/pick.js';
import { THEME } from './theme.js';

/**
 * 《流动的信息》主循环 —— 纯黑空洞版
 * 手稿框架程序化搭建 (structure.js) + 数字/信息流特效 (flow.js)。
 * 无海面 / 天空 / 月光 / 倒影, 仅中性布光 + 辉光, 让信息流成为唯一的光。
 */
const T = THEME;
const container = document.getElementById('app');

// ------------------------------------------------------------
// 渲染器 / 场景 / 相机
// ------------------------------------------------------------
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.toneMapping = THREE.AgXToneMapping;
renderer.toneMappingExposure = 1.0;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
container.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(T.background);
// 黑雾: 远处构件沉入黑洞, 建立空气深度而不改变纯黑背景
scene.fog = new THREE.FogExp2(0x000000, 0.0045);

// 极淡 IBL: 混凝土微反射与真实材质响应, 背景保持纯黑
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.12;
pmrem.dispose();

const camera = new THREE.PerspectiveCamera(T.camera.fov, window.innerWidth / window.innerHeight, 0.1, 600);
const DEFAULT_CAM = new THREE.Vector3(...T.camera.position);
const DEFAULT_TARGET = new THREE.Vector3(...T.camera.target);
const INTRO_FROM = new THREE.Vector3(...T.camera.introFrom);
const INTRO_TARGET = new THREE.Vector3(...T.camera.introTarget);
camera.position.copy(INTRO_FROM);

const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.dampingFactor = 0.05;
controls.target.copy(DEFAULT_TARGET);
controls.minDistance = T.camera.minDistance;
controls.maxDistance = T.camera.maxDistance;

const introStart = performance.now();
let introActive = true;

// ------------------------------------------------------------
// 中性布光 (无月光)
// ------------------------------------------------------------
scene.add(new THREE.AmbientLight(T.lights.ambient.color, T.lights.ambient.intensity));
for (const key of ['key', 'fill', 'rim']) {
  const l = T.lights[key];
  const dir = new THREE.DirectionalLight(l.color, l.intensity);
  dir.position.set(...l.position);
  if (key === 'key') {
    dir.castShadow = true;
    dir.shadow.mapSize.set(2048, 2048);
    dir.shadow.camera.near = 1;
    dir.shadow.camera.far = 140;
    const d = 36;
    dir.shadow.camera.left = -d;
    dir.shadow.camera.right = d;
    dir.shadow.camera.top = d;
    dir.shadow.camera.bottom = -d;
    dir.shadow.bias = -0.0002;
    dir.shadow.normalBias = 0.03;
  }
  scene.add(dir);
}

// ------------------------------------------------------------
// 手稿框架 + 信息流
// ------------------------------------------------------------
const structure = createStructure(scene, T.structure);
structure.group.traverse((o) => {
  if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; }
});
const flow = createFlow(scene, structure, T.flow);
const annotations = createAnnotations(scene, structure, T);
const ambience = createAmbience(scene, structure, T, flow);
const rebar = createRebar(scene, structure, T);
const pick = createPick(renderer, camera, structure, T);

let xrayOn = false;
const xrayBtn = document.getElementById('xray');
xrayBtn.addEventListener('click', () => {
  xrayOn = !xrayOn;
  xrayBtn.classList.toggle('is-on', xrayOn);
  xrayBtn.setAttribute('aria-pressed', String(xrayOn));
});

window.__diag = {
  project: T.id,
  models: { structure: true, flow: true, annotations: true, ambience: true },
  expected: 4,
  flow: flow.stats,
};

const loadingEl = document.getElementById('loading');
if (loadingEl) {
  loadingEl.style.opacity = '0';
  setTimeout(() => loadingEl.remove(), 1000);
}

// ------------------------------------------------------------
// 电影后期: 景深 -> 辉光 -> 分级(暗角/颗粒/色差/分离色调) -> 输出
// ------------------------------------------------------------
const { composer, bloom, bokeh, gradePass } = createComposer(renderer, scene, camera, T.post);

// ------------------------------------------------------------
// 动画循环
// ------------------------------------------------------------
const clock = new THREE.Clock();

function animate() {
  requestAnimationFrame(animate);
  const dt = clock.getDelta();
  const t = clock.elapsedTime;

  // 开场镜头: 3 秒缓入推进, 之后交还用户
  if (introActive) {
    const k = Math.min((performance.now() - introStart) / 3000, 1);
    const e = k * k * (3 - 2 * k);
    camera.position.lerpVectors(INTRO_FROM, DEFAULT_CAM, e);
    controls.target.lerpVectors(INTRO_TARGET, DEFAULT_TARGET, e);
    if (k >= 1) introActive = false;
  }

  window.__pulse = flow.update(t, dt);
  annotations.update(t);
  ambience.update(t);
  rebar.update(dt, xrayOn);
  // X-ray 时收紧辉光, 避免密集钢筋线把黑洞洗白
  const bk = Math.min(1, dt * 6);
  bloom.threshold += ((xrayOn ? 0.85 : T.post.bloomThreshold) - bloom.threshold) * bk;
  bloom.strength += ((xrayOn ? 0.45 : T.post.bloomStrength) - bloom.strength) * bk;
  gradePass.uniforms.uTime.value = t;
  bokeh.uniforms.focus.value = camera.position.distanceTo(controls.target);
  controls.update();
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
});
