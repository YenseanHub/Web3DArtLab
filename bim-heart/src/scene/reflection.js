import * as THREE from 'three';

/**
 * 平面水面倒影 —— 把主相机沿 y=0 镜像, 渲染场景到纹理,
 * 由 ocean shader 按波浪法线扰动采样。
 *
 * 关键: 海面自身必须隐藏 (否则递归), 心脏与水下元素也隐藏,
 * 让倒影只呈现水上的框架/残骸/天空 —— 与水下透出的心脏形成二元对照。
 */
export function createReflection(renderer, scene, camera) {
  const size = new THREE.Vector2();
  renderer.getDrawingBufferSize(size);
  const rtW = Math.max(640, Math.floor(size.x * 0.9));
  const rtH = Math.max(360, Math.floor(size.y * 0.9));

  const target = new THREE.WebGLRenderTarget(rtW, rtH, {
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
    format: THREE.RGBAFormat,
    // 保持 linear 工作空间: 采样值可直接与 THREE.Color uniforms 混合
    depthBuffer: true,
  });

  const virtualCamera = new THREE.PerspectiveCamera();
  // 记忆柱廊只存在于 layer 2: 仅镜像相机可见, 主相机永远看不见
  virtualCamera.layers.enable(2);
  const textureMatrix = new THREE.Matrix4();
  const lookDir = new THREE.Vector3();
  const lookPoint = new THREE.Vector3();

  function update(hidden) {
    // 镜像相机: 位置与目标点的 y 取反, up 也取反 (两次翻转相消, 图像不颠倒)
    camera.getWorldDirection(lookDir);
    lookPoint.copy(camera.position).add(lookDir);

    virtualCamera.position.set(camera.position.x, -camera.position.y, camera.position.z);
    virtualCamera.up.set(0, -1, 0);
    virtualCamera.lookAt(lookPoint.x, -lookPoint.y, lookPoint.z);
    virtualCamera.fov = camera.fov;
    virtualCamera.aspect = camera.aspect;
    virtualCamera.near = camera.near;
    virtualCamera.far = camera.far;
    virtualCamera.updateProjectionMatrix();
    virtualCamera.updateMatrixWorld();

    // 世界坐标 -> 反射纹理 UV ([0,1] 偏移矩阵)
    textureMatrix.set(
      0.5, 0.0, 0.0, 0.5,
      0.0, 0.5, 0.0, 0.5,
      0.0, 0.0, 0.5, 0.5,
      0.0, 0.0, 0.0, 1.0
    );
    textureMatrix.multiply(virtualCamera.projectionMatrix);
    textureMatrix.multiply(virtualCamera.matrixWorldInverse);

    for (const o of hidden) if (o) o.visible = false;
    const prev = renderer.getRenderTarget();
    renderer.setRenderTarget(target);
    renderer.clear();
    renderer.render(scene, virtualCamera);
    renderer.setRenderTarget(prev);
    for (const o of hidden) if (o) o.visible = true;
  }

  function resize(w, h) {
    target.setSize(
      Math.max(640, Math.floor(w * 0.9)),
      Math.max(360, Math.floor(h * 0.9))
    );
  }

  return { target, textureMatrix, update, resize };
}
