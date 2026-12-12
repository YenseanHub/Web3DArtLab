import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { BokehPass } from 'three/addons/postprocessing/BokehPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

// 管线: Render -> 景深 -> 辉光 -> 分级(暗角/颗粒/色差/分离色调) -> 输出
export function createComposer(renderer, scene, camera) {
  const hdrTarget = new THREE.WebGLRenderTarget(
    window.innerWidth, window.innerHeight,
    { type: THREE.HalfFloatType, samples: 4 }
  );
  const composer = new EffectComposer(renderer, hdrTarget);
  composer.setSize(window.innerWidth, window.innerHeight);

  composer.addPass(new RenderPass(scene, camera));

  // 景深: 焦点锁心脏, 虚化远景残骸与近处波纹; focus 由主循环动态更新
  const bokeh = new BokehPass(scene, camera, {
    focus: 54,
    aperture: 0.00011,
    maxblur: 0.0028,
  });
  composer.addPass(bokeh);

  const bloom = new UnrealBloomPass(
    new THREE.Vector2(window.innerWidth, window.innerHeight),
    0.55, 0.65, 0.90
  );
  composer.addPass(bloom);

  const gradePass = new ShaderPass({
    uniforms: {
      tDiffuse:    { value: null },
      uTime:       { value: 0 },
      uVignette:   { value: 0.95 },
      uGrain:      { value: 0.022 },
      uAberration: { value: 0.0009 },
      uSplit:      { value: 0.85 },   // 分离色调强度
    },
    vertexShader: /* glsl */`
      varying vec2 vUv;
      void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }
    `,
    fragmentShader: /* glsl */`
      uniform sampler2D tDiffuse;
      uniform float uTime, uVignette, uGrain, uAberration, uSplit;
      varying vec2 vUv;
      float rand(vec2 co){ return fract(sin(dot(co, vec2(12.9898,78.233)))*43758.5453); }
      void main(){
        vec2 uv = vUv;
        vec2 c = uv - 0.5;
        float r = texture2D(tDiffuse, uv + c * uAberration).r;
        float g = texture2D(tDiffuse, uv).g;
        float b = texture2D(tDiffuse, uv - c * uAberration).b;
        vec3 col = vec3(r,g,b);

        // 分离色调: 暗部青蓝 / 高光暖白, 冷暖拉开建立电影感
        float lum = dot(col, vec3(0.299,0.587,0.114));
        float shadowW = 1.0 - smoothstep(0.05, 0.55, lum);
        float highW = smoothstep(0.45, 1.0, lum);
        col = mix(col, col * vec3(0.82,0.93,1.10), shadowW * uSplit);
        col = mix(col, col * vec3(1.10,1.02,0.92), highW * uSplit);
        // 中间调压向冷青, 三段色调统一; 轻微提对比, 避免发灰
        float midW = smoothstep(0.12, 0.45, lum) * (1.0 - smoothstep(0.60, 0.95, lum));
        col = mix(col, col * vec3(0.93,1.00,1.05), midW * uSplit * 0.45);
        col *= 1.0 + (clamp(lum, 0.0, 1.2) - 0.5) * 0.06;

        float vig = 1.0 - uVignette * dot(c, c) * 1.2;
        col *= clamp(vig, 0.0, 1.0);
        float n = rand(uv * 1000.0 + fract(uTime)) - 0.5;
        col += n * uGrain;
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  composer.addPass(gradePass);

  composer.addPass(new OutputPass());
  return { composer, bloom, bokeh, gradePass };
}
