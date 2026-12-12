import * as THREE from 'three';

/**
 * 广漠海面 —— 自定义 GLSL ShaderMaterial
 * 顶点: 三层 Gerstner 波叠加起伏
 * 片元: 菲涅尔反射天空 + 落日高光带(glitter) + 深海水色 + 心脏红光涟漪
 */

// 大气色函数 —— 必须与 sky.js 中的定义逐字一致, 保证海天同色
const ATMOSPHERE = /* glsl */`
  vec3 atmosphere(vec3 d) {
    float h = d.y;
    vec3 c = mix(uHorizon, uMid, smoothstep(0.0, 0.34, h));
    c = mix(c, uTop, smoothstep(0.18, 0.80, h));
    c = mix(c, uTop * 0.55 + uHorizon * 0.45, smoothstep(0.0, -0.55, h));
    float sd = max(dot(d, normalize(uSunDir)), 0.0);
    c += uSunColor * (smoothstep(0.99915, 0.99965, sd) * 1.45
                    + pow(sd, 160.0) * 0.22
                    + pow(sd, 20.0) * 0.055);
    return c;
  }
`;

export function createOcean(sunDirection, heartGlowUniform) {
  const uniforms = {
    uTime:        { value: 0 },
    uSunDir:      { value: sunDirection.clone() },
    uSunColor:    { value: new THREE.Color(0x9fb6c8) },   // 与天空一致: 苍白寒日
    uDeepColor:   { value: new THREE.Color(0x030911) },   // 更深冷的深海
    uShallowColor:{ value: new THREE.Color(0x0e2632) },   // 冷青浅水
    uSkyTop:      { value: new THREE.Color(0x101a2c) },   // 保留但未参与大气计算
    uSkyHorizon:  { value: new THREE.Color(0x6b8296) },   // 保留但未参与大气计算
    // 大气色参数 —— 与天空 shader 逐字一致 (数值必须同步, 否则分层复发)
    uHorizon:     { value: new THREE.Color(0x6b8296) },
    uMid:         { value: new THREE.Color(0x2c3c52) },
    uTop:         { value: new THREE.Color(0x060c18) },
    uHeartPos:    { value: new THREE.Vector3(0, -1.0, 0) },
    uBeatTimes:   { value: new THREE.Vector3(-1e3, -1e3, -1e3) },   // 最近三次心跳起跳时刻
    uHeartColor:  { value: new THREE.Color(0xff2a1f) },
    uHeartBeat:   heartGlowUniform, // 外部驱动的心跳强度 0..1
    uFogDensity:  { value: 0.0010 },   // 收敛: 中景保留海面细节, 不再一片灰雾
    uRevealRadius:{ value: 5.5 },   // 心脏附近海面局部透出的半径
    uMemory:      { value: 0 },   // 记忆泄露强度: 期间中环海面变得更像镜子
    // 平面倒影: 镜像相机渲染的纹理 + 世界坐标->UV 矩阵
    uReflection:      { value: null },
    uReflectionMatrix:{ value: new THREE.Matrix4() },
  };

  const vertexShader = /* glsl */`
    uniform float uTime;
    uniform vec3 uBeatTimes;
    uniform vec3 uHeartPos;
    uniform mat4 uReflectionMatrix;
    varying vec3 vWorldPos;
    varying vec3 vNormal;
    varying float vWaveHeight;
    varying vec4 vReflectUv;

    // ---- 值噪声 + FBM: 用于打乱波浪规律性 ----
    float hash21(vec2 p) {
      return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
    }
    float vnoise(vec2 p) {
      vec2 i = floor(p);
      vec2 f = fract(p);
      vec2 u = f * f * (3.0 - 2.0 * f);
      return mix(mix(hash21(i), hash21(i + vec2(1.0, 0.0)), u.x),
                 mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), u.x), u.y);
    }
    float fbm(vec2 p) {
      float v = 0.0;
      float a = 0.5;
      for (int i = 0; i < 4; i++) {
        v += a * vnoise(p);
        p *= 2.03;
        a *= 0.5;
      }
      return v;
    }

    // Gerstner 波: 相位扰动 + 波群包络
    vec2 rot2(vec2 v, float a) {
      float c = cos(a), s = sin(a);
      return vec2(c * v.x - s * v.y, s * v.x + c * v.y);
    }
    vec3 gerstner(vec2 dir, float steep, float wavelength, float speed,
                  float phase, float envelope, vec2 pos, float t,
                  inout vec3 tangent, inout vec3 binormal) {
      float k = 6.2831853 / wavelength;
      float c = sqrt(9.8 / k) * speed;
      vec2 d = normalize(dir);
      float f = k * (dot(d, pos) - c * t) + phase;
      float amp = (steep / k) * envelope;
      float s = sin(f), co = cos(f);
      float q = steep * envelope;
      tangent   += vec3(-d.x * d.x * q * s, d.x * q * co, -d.x * d.y * q * s);
      binormal  += vec3(-d.x * d.y * q * s, d.y * q * co, -d.y * d.y * q * s);
      return vec3(d.x * amp * co, amp * s, d.y * amp * co);
    }

    void main() {
      vec3 p = position;
      vec4 wp0 = modelMatrix * vec4(p, 1.0);
      vec2 pos = wp0.xz;

      // 两级域扭曲: 低频弯曲 + 中频破碎
      vec2 warpLo = vec2(
        fbm(pos * 0.011 + vec2(uTime * 0.03, 0.0)),
        fbm(pos * 0.011 + vec2(37.2, uTime * 0.026))
      ) - 0.5;
      vec2 warpHi = vec2(
        vnoise(pos * 0.048 + vec2(uTime * 0.06, 13.4)),
        vnoise(pos * 0.048 + vec2(8.9, -uTime * 0.055))
      ) - 0.5;
      vec2 wpos = pos + warpLo * 30.0 + warpHi * 11.0;

      // 波群包络: 局部浪高起伏, 局部近乎平 (方差加大, 碎浪区更随机)
      float group = 0.30 + 1.10 * vnoise(pos * 0.0065 + vec2(uTime * 0.012, -uTime * 0.008));
      group = clamp(group, 0.2, 1.6);

      // 共享相位扰动场, 各层按不同系数混合, 波峰间距不均 (幅度加大)
      float phLo = (vnoise(pos * 0.018 + vec2(uTime * 0.02, 4.7)) - 0.5) * 5.2;
      float phHi = (vnoise(pos * 0.041 + vec2(11.3, -uTime * 0.026)) - 0.5) * 3.6;

      // 逐波方向抖动: 打破平行波脊的规律感
      vec2 d1 = rot2(vec2( 1.0,  0.3),  (vnoise(pos * 0.013 + vec2( 0.0, uTime * 0.010)) - 0.5) * 0.9);
      vec2 d2 = rot2(vec2(-0.6,  1.0),  (vnoise(pos * 0.013 + vec2( 9.1, uTime * 0.010)) - 0.5) * 0.9);
      vec2 d3 = rot2(vec2( 0.8, -0.7),  (vnoise(pos * 0.013 + vec2(18.2, uTime * 0.010)) - 0.5) * 0.9);
      vec2 d4 = rot2(vec2(-1.0, -0.2),  (vnoise(pos * 0.013 + vec2(27.3, uTime * 0.010)) - 0.5) * 0.9);
      vec2 d5 = rot2(vec2( 0.35, 1.0),  (vnoise(pos * 0.013 + vec2(36.4, uTime * 0.010)) - 0.5) * 0.9);
      vec2 d6 = rot2(vec2(-0.9, -0.45), (vnoise(pos * 0.013 + vec2(45.5, uTime * 0.010)) - 0.5) * 0.9);

      vec3 tangent = vec3(1.0, 0.0, 0.0);
      vec3 binormal = vec3(0.0, 0.0, 1.0);
      vec3 disp = vec3(0.0);
      disp += gerstner(d1, 0.075, 52.0, 0.65, phLo *  1.00 + phHi *  0.35, group, wpos, uTime, tangent, binormal);
      disp += gerstner(d2, 0.055, 33.0, 0.72, phLo * -0.80 + phHi *  0.60, group, wpos, uTime, tangent, binormal);
      disp += gerstner(d3, 0.040, 21.0, 0.85, phLo *  0.65 + phHi * -0.90, group, wpos, uTime, tangent, binormal);
      disp += gerstner(d4, 0.028, 13.0, 1.00, phLo * -0.55 + phHi *  1.00, group, wpos, uTime, tangent, binormal);
      disp += gerstner(d5, 0.020, 12.0, 1.15, phLo *  0.90 + phHi *  0.75, group, wpos, uTime, tangent, binormal);
      disp += gerstner(d6, 0.014, 10.0, 1.30, phLo * -0.70 + phHi * -0.80, group, wpos, uTime, tangent, binormal);
      // 局部短碎浪: 噪声门控出一片一片的细碎波纹, 而非整海均匀
      float chopGate = smoothstep(0.42, 0.72, vnoise(pos * 0.02 - vec2(uTime * 0.01, uTime * 0.008)));
      disp += gerstner(vec2(0.2, -1.0), 0.012, 7.0, 1.5, phHi * 1.3, group * chopGate, wpos, uTime, tangent, binormal);

      float swell = (fbm(pos * 0.018 + vec2(uTime * 0.02, uTime * 0.02)) - 0.5) * 0.9 * group;
      disp.y += swell;

      // 心跳环波: 每次搏动从心口推出一圈涌浪, 源处极轻、
      // 推进到整片海逐渐饱满, 远端淡出 —— 心推动整片海
      for (int i = 0; i < 3; i++) {
        float age = uTime - uBeatTimes[i];
        if (age > 0.0 && age < 40.0) {
          float r = age * 13.0;
          vec2 rel = pos - uHeartPos.xz;
          float d = length(rel);
          float width = 5.0 + r * 0.07;
          float g = exp(-pow(d - r, 2.0) / (2.0 * width * width));
          float grow = smoothstep(3.0, 45.0, r) * (1.0 - smoothstep(200.0, 430.0, r));
          float amp = 0.16 * grow * exp(-age * 0.09);
          disp.y += amp * g;
          float slope = amp * g * (-(d - r) / (width * width));
          vec2 rad = rel / max(d, 0.001);
          tangent.y += slope * rad.x;
          binormal.y += slope * rad.y;
        }
      }

      vec3 newPos = p + disp;
      vec3 n = normalize(cross(binormal, tangent));
      vNormal = normalize(mat3(modelMatrix) * n);
      vec4 wp = modelMatrix * vec4(newPos, 1.0);
      vWorldPos = wp.xyz;
      vWaveHeight = disp.y;
      // 反射纹理投影坐标 (用未受 shader 扰动的真实世界坐标)
      vReflectUv = uReflectionMatrix * vec4(wp.xyz, 1.0);
      gl_Position = projectionMatrix * viewMatrix * wp;
    }
  `;

  const fragmentShader = /* glsl */`
    uniform float uTime;
    uniform vec3 uSunDir;
    uniform vec3 uSunColor;
    uniform vec3 uDeepColor;
    uniform vec3 uShallowColor;
    uniform vec3 uSkyTop;
    uniform vec3 uSkyHorizon;
    uniform vec3 uHorizon;
    uniform vec3 uMid;
    uniform vec3 uTop;
    uniform vec3 uHeartPos;
    uniform vec3 uHeartColor;
    uniform float uHeartBeat;
    uniform float uFogDensity;
    uniform float uRevealRadius;
    uniform float uMemory;
    uniform sampler2D uReflection;
    varying vec3 vWorldPos;
    varying vec3 vNormal;
    varying float vWaveHeight;
    varying vec4 vReflectUv;

    ${ATMOSPHERE}

    // 低频噪声: 让远处雾气浓淡不均、缓慢流动
    float fogHash(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7)))*43758.5453); }
    float fogNoise(vec2 p){
      vec2 i = floor(p), f = fract(p);
      vec2 u = f*f*(3.0-2.0*f);
      return mix(mix(fogHash(i), fogHash(i+vec2(1.0,0.0)), u.x),
                 mix(fogHash(i+vec2(0.0,1.0)), fogHash(i+vec2(1.0,1.0)), u.x), u.y);
    }

    void main() {
      vec3 N = normalize(vNormal);
      vec3 V = normalize(cameraPosition - vWorldPos);
      vec3 L = normalize(uSunDir);

      // 近景微法线: 高频细波纹, 只贴近相机, 中远景保持 Gerstner 大波形
      float camDist0 = length(cameraPosition - vWorldPos);
      float microW = 1.0 - smoothstep(24.0, 80.0, camDist0);
      if (microW > 0.001) {
        vec2 mp = vWorldPos.xz * 0.5;
        float e = 0.35;
        float n0 = fogNoise(mp + vec2(uTime * 0.10, -uTime * 0.07));
        float nx = fogNoise(mp + vec2(e, 0.0) + vec2(uTime * 0.10, -uTime * 0.07));
        float nz = fogNoise(mp + vec2(0.0, e) + vec2(uTime * 0.10, -uTime * 0.07));
        N = normalize(N + vec3((n0 - nx) * 0.16, 0.0, (n0 - nz) * 0.16) * microW);
      }

      // 菲涅尔
      float fres = pow(1.0 - max(dot(N, V), 0.0), 4.0);
      fres = mix(0.04, 1.0, fres);

      // 反射方向 -> 同一大气色函数 (与天空统一)
      vec3 R = reflect(-V, N);
      vec3 sky = atmosphere(R);

      // ---- 平面倒影: 采样镜像相机渲染的场景纹理 ----
      // 波浪法线扰动 UV, 让框架倒影在水面碎裂扭曲
      vec2 reflUv = vReflectUv.xy / max(vReflectUv.w, 0.0001);
      reflUv += N.xz * 0.018
              + vec2(fogNoise(vWorldPos.xz * 0.09 + uTime * 0.06),
                     fogNoise(vWorldPos.zx * 0.09 - uTime * 0.05)) * 0.02 - 0.01;
      vec2 reflClamp = clamp(reflUv, 0.002, 0.998);
      // 投影落在纹理外时不用倒影 (视线朝海平线远处, UV 会越界)
      float reflInside = step(0.002, reflUv.x) * step(reflUv.x, 0.998) *
                         step(0.002, reflUv.y) * step(reflUv.y, 0.998);
      vec3 reflTex = texture2D(uReflection, reflClamp).rgb;
      // 倒影只在建筑周围聚焦: 让远处/前景水面保持原本的深海暗调,
      // 不要整片海面都变成天空的镜子 (否则苍凉感尽失)
      float centerDist = length(vWorldPos.xz);
      float reflZone = 1.0 - smoothstep(18.0, 46.0, centerDist);
      float camDist = length(cameraPosition - vWorldPos);
      float reflFade = 1.0 - smoothstep(120.0, 240.0, camDist);
      float reflMix = reflInside * reflZone * reflFade * 0.68;
      // 记忆泄露时, 柱廊镜像所在的中环海面局部提反射 —— 海短暂变成镜子
      float memZone = smoothstep(14.0, 24.0, centerDist) * (1.0 - smoothstep(50.0, 75.0, centerDist));
      reflMix = clamp(reflMix + uMemory * memZone * 0.55, 0.0, 1.0);

      // 落日高光带 (Blinn + 细碎 glitter): 高频噪声门控出离散闪点,
      // 压低宽泛镜面项, 光路由"糊白块"变成一条碎钻光带
      vec3 H = normalize(L + V);
      float spec = pow(max(dot(N, H), 0.0), 420.0);
      float glit = fogNoise(vWorldPos.xz * 0.9 + vec2(uTime * 0.16, -uTime * 0.12)) *
                   fogNoise(vWorldPos.xz * 0.55 - vec2(uTime * 0.09, uTime * 0.14));
      glit = smoothstep(0.25, 0.70, glit);
      spec *= 0.035 + 1.9 * glit * glit;
      // 连续低幂镜面: 把离散闪点连成一条完整光路
      float sheen = pow(max(dot(N, H), 0.0), 60.0);

      // 基础水色: 波高 + 噪声共同决定深浅
      float waterN = fogNoise(vWorldPos.xz * 0.045 + vec2(uTime * 0.02, -uTime * 0.015));
      float depthMix = clamp(vWaveHeight * 0.42 + 0.5 + (waterN - 0.5) * 0.45, 0.0, 1.0);
      vec3 water = mix(uDeepColor, uShallowColor, depthMix * 0.7);

      // 合成: 倒影直接混入, 但只保留"暗于天空"的部分 ——
      // 建筑/残骸的镜像是深色剪影, 倒影里的亮天空/太阳被裁掉, 不会点亮海面
      vec3 reflDark = min(reflTex, sky * 0.75);   // 倒影整体压暗, 不抢心脏焦点
      vec3 skyRefl = mix(sky, reflDark, reflMix);
      vec3 color = mix(water, skyRefl, fres * 0.85);
      color += uSunColor * (spec * 1.35 + sheen * 0.06);   // 闪点峰值交给 bloom 收滚

      // 建筑四柱脚接触阴影: 按世界坐标到 (±6.2,±6.2) 的距离, 贴合海面的暗斑
      vec2 cp = abs(vWorldPos.xz) - vec2(6.2);
      float contact = 1.0 - smoothstep(0.0, 4.5, length(cp));
      color *= 1.0 - contact * 0.42;

      // 心脏红光在水面的涟漪反射 + 局部透明露出水下心脏
      vec2 toHeart = vWorldPos.xz - uHeartPos.xz;
      float d = length(toHeart);
      // 涟漪: 双频叠加 + 噪声扰动波前, 消除"同心圆贴图"感;
      // 亮度随心跳呼吸, 向外传播的波包随距离衰减
      float ripN = fogNoise(vWorldPos.xz * 0.35 + vec2(uTime * 0.05, 0.0)) - 0.5;
      float wave1 = 0.5 + 0.5 * sin(d * 1.7 - uTime * 2.6 + ripN * 2.4);
      float wave2 = 0.5 + 0.5 * sin(d * 3.1 - uTime * 3.4 - ripN * 1.8);
      float ripple = exp(-d * 0.40) * (wave1 * 0.78 + wave2 * 0.22);
      ripple *= 0.35 + 0.65 * uHeartBeat;
      color += uHeartColor * ripple * 0.55;
      // 心口正上方一团体积红光: 不随波纹闪烁的稳定"光源感"
      color += uHeartColor * exp(-d * d * 0.10) * (0.10 + 0.22 * uHeartBeat);

      // 心脏上方局部透明: 让"掩藏于水下"的赤诚之心透出 (呼应手稿二元对立)
      float reveal = 1.0 - smoothstep(uRevealRadius * 0.1, uRevealRadius * 1.15, d);
      reveal = pow(reveal, 1.6);  // 更柔和的中心集中过渡
      float alpha = mix(1.0, 0.22, reveal);

      // ---- 远处雾气 (收敛版: 中景保留海面细节, 仅远端消隐几何边界) ----
      float dist = length(cameraPosition - vWorldPos);
      // 主距离雾: 指数衰减 (密度调低约 40%)
      float fog = 1.0 - exp(-uFogDensity * dist);
      // 贴海平线只补一丝雾, 不再堆出亮带
      float viewY = abs(normalize(vWorldPos - cameraPosition).y);
      float horizonWeight = 1.0 - smoothstep(0.0, 0.28, viewY);
      fog += horizonWeight * 0.04;
      // 低频噪声让雾气浓淡不均、随时间缓慢流动 (幅度收敛)
      float fogN = fogNoise(vWorldPos.xz * 0.008 + vec2(uTime * 0.015, uTime * 0.01));
      fog *= 0.80 + 0.32 * fogN;
      // 视线方向 —— 与天空 shader 用同一输入
      vec3 viewDir = normalize(vWorldPos - cameraPosition);
      // 远端雾色 = 同一大气函数, 与天空严格同色 (数学上消除分层)
      vec3 farFog = atmosphere(viewDir);
      // ★ 雾色按"距离"平滑混合: 近海暗 -> 远海亮(大气色)。
      // 起点推远: 中景不吃亮灰雾色, 海面波纹与残骸剪影更清楚
      float toFar = smoothstep(40.0, 260.0, dist);
      vec3 nearFog = mix(uDeepColor, uShallowColor, 0.35);
      vec3 fogColor = mix(nearFog, farFog, toFar);

      // 贴海流动雾带: 只留一丝体积感 (原来 0.45 会把中远海糊成灰片)
      float mistN = fogNoise(vWorldPos.xz * 0.014 + vec2(uTime * 0.02, -uTime * 0.012)) *
                    fogNoise(vWorldPos.xz * 0.006 - vec2(uTime * 0.008, uTime * 0.015));
      float inTrough = smoothstep(0.6, -1.2, vWaveHeight);
      float mistBand = mistN * (0.40 + 0.60 * inTrough) * horizonWeight * smoothstep(30.0, 120.0, dist);

      fog = clamp(fog + mistBand * 0.18, 0.0, 1.0);
      // ★ 完全雾化阈值推远: 旧值 150~300 让 300 单位外整片变灰, 是"雾太多"的主因。
      // 现在 260~500 才渐次融入大气色; 海面半宽 700, 边缘(dist≥500)仍 fog=1
      // 且雾色=atmosphere(viewDir), 与天球严格同色 —— 不牺牲已修好的海天无缝。
      fog = max(fog, smoothstep(260.0, 500.0, dist));
      color = mix(color, fogColor, fog);

      gl_FragColor = vec4(color, alpha);
    }
  `;

  // 海面半宽 700, 天球半径 900 (>海面半宽) 包住海面:
  // 这样地平线处看到的是天球下半球(与天空同一大气函数), 而不是海面有限平面的硬边,
  // 从几何上消除黑线断层 (天球半径在 sky.js)
  const geo = new THREE.PlaneGeometry(1400, 1400, 480, 480);
  geo.rotateX(-Math.PI / 2);
  const mat = new THREE.ShaderMaterial({
    uniforms, vertexShader, fragmentShader,
    side: THREE.DoubleSide,
    transparent: true,
    depthWrite: true,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'Ocean';
  mesh.position.y = 0;

  return { mesh, uniforms };
}
