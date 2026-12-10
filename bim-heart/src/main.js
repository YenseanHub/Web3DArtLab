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
import { createQuality } from './scene/quality.js';
import { createInteraction } from './scene/interaction.js';

// ------------------------------------------------------------
// 基础
// ------------------------------------------------------------
const container = document.getElementById('app');

const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.toneMapping = THREE.AgXToneMapping;   // AgX 高光滚降更柔, 比 ACES 更接近 CG 电影感
renderer.toneMappingExposure = 1.0;   // 保留冷寂深蓝暗调, 不让 AgX 把天空抬成浅灰
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;   // PCFSoft 已废弃回退到 PCF; radius 调柔即可
container.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.fog = new THREE.FogExp2(0x0e1724, 0.0014);   // 冷蓝灰雾 (收敛: 远处残骸/框架不再被灰雾吞掉)

const camera = new THREE.PerspectiveCamera(42, window.innerWidth / window.innerHeight, 0.1, 1000);
camera.position.set(34, 7, 44);   // CG 构图: 降机位贴水面 + 推近, 主体占画面 25~35%
const DEFAULT_CAM = camera.position.clone();
const DEFAULT_TARGET = new THREE.Vector3(0, 0.6, 0);

const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.dampingFactor = 0.05;
controls.target.copy(DEFAULT_TARGET);
controls.minDistance = 10;
controls.maxDistance = 160;
controls.maxPolarAngle = Math.PI * 0.52;   // 不让相机钻到海面下太多
controls.autoRotate = false;   // 关闭自动旋转, 由用户手动探索

// 开场镜头推进动画: 3 秒从远景滑到 DEFAULT_CAM, 建立镜头语言的第一印象
const introStart = performance.now();
let introActive = true;

// 预设机位: 交互层触发的镜头段落, 平滑过渡, 用户一拖动即接管
const VIEWS = {
  wide:    { pos: new THREE.Vector3(66, 25, 86),  target: new THREE.Vector3(0, 0.8, 0) },
  heart:   { pos: new THREE.Vector3(14, 3.2, 18), target: new THREE.Vector3(-1.6, -0.6, 1.2) },
  horizon: { pos: new THREE.Vector3(38, 2.4, 52), target: new THREE.Vector3(0, 1.6, -30) },
};
let cameraTween = null;
function gotoView(name) {
  const v = VIEWS[name];
  if (!v) return;
  introActive = false;
  cameraTween = {
    fromPos: camera.position.clone(), fromTarget: controls.target.clone(),
    toPos: v.pos.clone(), toTarget: v.target.clone(),
    start: performance.now(), duration: 1400,
  };
}
controls.addEventListener('start', () => { cameraTween = null; });

// 点击心脏触发的额外搏动, 叠加到心跳并随时间衰减
let pulse = 0;
function triggerPulse() { pulse = 1; }

// ------------------------------------------------------------
// 太阳方向 (落日低角度)
// ------------------------------------------------------------
const sunDirection = new THREE.Vector3(-0.75, 0.16, -0.6).normalize();

// ------------------------------------------------------------
// 天空 + 海面
// ------------------------------------------------------------
const sky = createSky(sunDirection);
// IBL: 把天空穹顶烘焙成 PMREM 环境贴图, PBR 材质由此获得真实的天光反射与明暗过渡
const pmrem = new THREE.PMREMGenerator(renderer);
const envScene = new THREE.Scene();
envScene.add(sky.mesh);
// 天空球半径 900, 必须把 fromScene 的 far 抬到 1000, 否则被远裁剪面切掉烘焙成全黑
scene.environment = pmrem.fromScene(envScene, 0.04, 0.1, 1000).texture;
scene.environmentIntensity = 0.7;   // 天光强度: 冷寂基调下不喧宾夺主
pmrem.dispose();
scene.add(sky.mesh);

// 心跳强度 uniform —— 驱动水面涟漪
const heartBeatUniform = { value: 0 };
const ocean = createOcean(sunDirection, heartBeatUniform);
ocean.mesh.renderOrder = 10;   // 透明海面在心脏之后绘制
scene.add(ocean.mesh);

// 程序化混凝土微表面贴图, 供框架与残骸共用
const concreteMaps = createConcreteMaps();

// 周围漂浮的残柱断梁 —— 用与海面一致的波高采样, 随波纹起伏
const debris = createDebris(scene, concreteMaps);

// 深海纵深: 悬浮微粒 + 柱基深潜 + 静态水下光柱
const depth = createDepth(scene);

// 平面倒影: 镜像相机渲染水上场景 -> 纹理, 由海面 shader 采样
const reflection = createReflection(renderer, scene, camera);
ocean.uniforms.uReflection.value = reflection.target.texture;

// ------------------------------------------------------------
// 光照 —— 落日主光 + 冷色环境光
// ------------------------------------------------------------
const sunLight = new THREE.DirectionalLight(0xcddced, 2.4);   // 寒日冷光, 略微提亮配合 IBL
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
sunLight.shadow.normalBias = 0.02;   // 沿法线偏移, 消除混凝土表面阴影痤疮
sunLight.shadow.radius = 3;          // 柔化 PCF 边缘
scene.add(sunLight);

scene.add(new THREE.HemisphereLight(0x8ea9c8, 0x050a12, 0.45));   // IBL 已承担主要天光, 半球光退居补光

// 轮廓光: 冷白贴背光, 压低强度拉开与主光的光比, 避免整面提亮
const rimLight = new THREE.DirectionalLight(0xdce9f7, 0.92);
rimLight.position.set(0.65, 0.42, 0.62).multiplyScalar(60);   // 与主光异侧
scene.add(rimLight);

// 大气体积光: 沿太阳方向的柔和漏光带
const shafts = createVolumetricShafts(scene, sunDirection);

// 心脏赤诚红光 —— 随心跳脉动
const heartLight = new THREE.PointLight(0xff2a12, 0, 40, 2);
heartLight.position.set(0, -1.0, 0);
scene.add(heartLight);

// ------------------------------------------------------------
// 加载 GLB
// ------------------------------------------------------------
const loader = new GLTFLoader();
let heartMixer = null;
let heartGroup = null;
let heartMesh = null;

function hideLoading() {
  const loading = document.getElementById('loading');
  if (!loading) return;
  loading.style.opacity = '0';
  setTimeout(() => loading.remove(), 1000);
}

function loadModels() {
  const manager = new THREE.LoadingManager();
  manager.onLoad = hideLoading;
  // 兜底: 加载异常时不让遮罩永久盖住场景
  setTimeout(hideLoading, 6000);

  // 暴露诊断信息 (供视觉QA脚本读取)
  window.__diag = { frameLoaded: false, heartLoaded: false, morphCount: 0, animations: 0 };
  loader.manager = manager;

  // 框架
  loader.load('/models/ocean_bench_frame.glb', (gltf) => {
    window.__diag.frameLoaded = true;
    const frame = gltf.scene;
    frame.name = 'OceanBenchFrame';   // 供交互层拾取分类
    frame.traverse((o) => {
      if (o.isMesh) {
        o.castShadow = true;
        o.receiveShadow = true;
        if (o.material) {
          // 程序化法线+粗糙度贴图, 打破纯色塑料感; 棱边由 IBL 产生微反射
          o.material.roughness = 0.72;
          o.material.metalness = 0.05;
          o.material.envMapIntensity = 0.9;
          o.material.normalMap = concreteMaps.normalMap;
          o.material.normalScale = new THREE.Vector2(0.52, 0.52);
          o.material.roughnessMap = concreteMaps.roughnessMap;
        }
      }
    });
    scene.add(frame);
  });

  // 心脏
  loader.load('/models/ocean_bench_heart.glb', (gltf) => {
    window.__diag.heartLoaded = true;
    heartGroup = gltf.scene;
    // 定位: 板凳四柱围合的建筑内部, 天井正下方、海面之下 (心藏于建筑之中)
    heartGroup.position.set(-1.6, -1.35, 1.2);
    heartGroup.rotation.set(-0.15, 0.5, 0.22);   // 心尖朝右下, 大血管朝上偏左的解剖姿态
    heartGroup.scale.setScalar(1.45);
    // 同步给海面 shader, 使心脏上方局部透出
    ocean.uniforms.uHeartPos.value.copy(heartGroup.position);
    ocean.uniforms.uRevealRadius.value = 5.0;   // 透光区聚焦在建筑内部心脏上方
    heartLight.position.set(heartGroup.position.x, -0.3, heartGroup.position.z);

    heartGroup.traverse((o) => {
      if (o.isMesh) {
        heartMesh = o;
        o.castShadow = false;
        // 湿润血肉质感: 清漆层 + 次表面散射(透射/厚度/吸收色) + 自发光
        // 手动构造 Physical: GLB 材质是 Standard, copy() 会因缺 Vector2 字段报错
        if (o.material) {
          const src = o.material;
          o.material = new THREE.MeshPhysicalMaterial({
            color: src.color ? src.color.clone() : new THREE.Color(0xffffff),
            map: src.map || null,
            normalMap: src.normalMap || null,
            roughnessMap: src.roughnessMap || null,
            metalnessMap: src.metalnessMap || null,
            emissive: new THREE.Color(0xff1405),
            emissiveIntensity: 0.65,
            roughness: 0.38,
            metalness: 0,
            clearcoat: 0.9,
            clearcoatRoughness: 0.2,
            envMapIntensity: 1.2,
            transmission: 0.18,                       // 透光: 边缘透出背后光, 不宜过亮
            thickness: 2.4,                           // 体积厚度, 驱动吸收
            attenuationColor: new THREE.Color(0xc41406),
            attenuationDistance: 0.9,                 // 越厚越偏赤红, 模拟血液吸收
            ior: 1.4,
          });
        }
        // 启用 morph target
        if (o.morphTargetInfluences && o.morphTargetInfluences.length) {
          o.morphTargetInfluences[0] = 0;
          window.__diag.morphCount = o.morphTargetInfluences.length;
        }
      }
    });
    scene.add(heartGroup);

    // 心跳动画 mixer
    if (gltf.animations && gltf.animations.length) {
      heartMixer = new THREE.AnimationMixer(heartGroup);
      const action = heartMixer.clipAction(gltf.animations[0]);
      action.setLoop(THREE.LoopRepeat, Infinity);
      action.play();
      window.__diag.animations = gltf.animations.length;
    }
  });
}
loadModels();

// ------------------------------------------------------------
// 后处理
// ------------------------------------------------------------
const { composer, bloom, bokeh, gradePass } = createComposer(renderer, scene, camera);

// 帧率自适应 + 轻量交互层
const quality = createQuality({ renderer, composer });
const interaction = createInteraction({
  scene, camera, renderer, controls,
  onPulse: triggerPulse,
  onView: gotoView,
});

// ------------------------------------------------------------
// 动画循环
// ------------------------------------------------------------
const clock = new THREE.Clock();

function animate() {
  requestAnimationFrame(animate);
  // 注意: getElapsedTime() 内部会调用 getDelta() 消耗时间差,
  // 必须先取 getDelta() 再读 clock.elapsedTime, 否则 mixer.update(dt) 得到的 dt≈0, 动画不推进
  const dt = clock.getDelta();
  const t = clock.elapsedTime;

  quality.update(dt);
  interaction.update(t);
  sky.uniforms.uTime.value = t;
  ocean.uniforms.uTime.value = t;
  gradePass.uniforms.uTime.value = t;
  debris.update(t);   // 残骸贴着波浪漂浮
  depth.update(t);    // 悬浮微粒缓慢下沉漂移

  // 开场镜头: 3 秒缓入推进, 之后交还用户控制
  if (introActive) {
    const k = Math.min((performance.now() - introStart) / 3000, 1);
    const e = k * k * (3 - 2 * k);
    camera.position.lerpVectors(new THREE.Vector3(66, 25, 86), DEFAULT_CAM, e);
    controls.target.lerpVectors(new THREE.Vector3(0, 0.8, 0), DEFAULT_TARGET, e);
    if (k >= 1) introActive = false;
  }
  if (cameraTween) {
    const k = Math.min((performance.now() - cameraTween.start) / cameraTween.duration, 1);
    const e = k * k * (3 - 2 * k);
    camera.position.lerpVectors(cameraTween.fromPos, cameraTween.toPos, e);
    controls.target.lerpVectors(cameraTween.fromTarget, cameraTween.toTarget, e);
    if (k >= 1) cameraTween = null;
  }

  // 心跳: morph 脉动 + 点击额外搏动, 同步光与水面涟漪
  let beat = 0;
  if (heartMesh && heartMesh.morphTargetInfluences && heartMesh.morphTargetInfluences.length) {
    beat = heartMesh.morphTargetInfluences[0];
  }
  pulse *= Math.exp(-dt * 2.2);
  const displayBeat = Math.min(1, beat + pulse * 0.85);
  heartBeatUniform.value = displayBeat;
  window.__beatValue = displayBeat;
  heartLight.intensity = 8 + displayBeat * 55;
  heartLight.color.setHSL(0.02, 0.95, 0.35 + displayBeat * 0.2);
  // bloom 强度保持恒定: 太阳/落日光芒不随心跳闪烁; 搏动感只由心脏点光源与 morph 表现
  // bloom.strength 在 createComposer 中设为固定值, 此处不再随 beat 改动

  if (heartMixer) heartMixer.update(dt);
  controls.update();
  shafts.update(t, camera);   // 光片朝向相机, 保持沿太阳方向

  // 景深焦点: 始终锁在心脏, 用户拉近拉远主体都保持清晰
  const focusTarget = heartGroup ? heartGroup.position : DEFAULT_TARGET;
  bokeh.uniforms.focus.value = camera.position.distanceTo(focusTarget);

  // 天球跟随相机: 否则相机拉远到 maxDistance(160) 时, 天球远端 900+160=1060
  // 超出相机 far(1000) 被远裁剪面切掉, 露出黑色背景 —— 画面上就是一个"黑球"缺口
  // (默认机位 108 也已经 1008>1000, 同样有轻微裁剪)
  sky.mesh.position.copy(camera.position);

  // 先渲染反射纹理: 隐藏海面自身 + 水下元素 + 心脏,
  // 让倒影只映出水上的框架/残骸/天空 (水下心脏仍透过海面 alpha 直接可见)
  reflection.update([ocean.mesh, heartGroup, shafts.group, ...depth.hidden]);
  ocean.uniforms.uReflectionMatrix.value.copy(reflection.textureMatrix);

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
  reflection.resize(window.innerWidth, window.innerHeight);
});
