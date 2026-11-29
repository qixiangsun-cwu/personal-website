import * as THREE from 'three';

/**
 * 天空球：渐变 + 太阳（月）盘 + 云 + 星空
 */
export class Sky {
  constructor() {
    this.uniforms = {
      uTop: { value: new THREE.Color(0x9dc0d4) },
      uMid: { value: new THREE.Color(0xd8e2e4) },
      uLow: { value: new THREE.Color(0xf2ead8) },
      uSunDir: { value: new THREE.Vector3(-0.4, 0.35, -0.85).normalize() },
      uSunColor: { value: new THREE.Color(0xffe0b0) },
      uSunSize: { value: 0.045 },
      uNight: { value: 0 },
      uTime: { value: 0 },
      uCloud: { value: 0.42 },
      uCloudColor: { value: new THREE.Color(0xffffff) }
    };

    const geo = new THREE.SphereGeometry(700, 48, 32);
    const mat = new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      vertexShader: /* glsl */`
        varying vec3 vDir;
        void main() {
          vDir = normalize(position);
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: /* glsl */`
        precision highp float;
        uniform vec3 uTop, uMid, uLow, uSunColor, uCloudColor;
        uniform vec3 uSunDir;
        uniform float uSunSize, uNight, uTime, uCloud;
        varying vec3 vDir;

        float hash(vec2 p) {
          return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
        }
        float vnoise(vec2 p) {
          vec2 i = floor(p), f = fract(p);
          vec2 u = f * f * (3.0 - 2.0 * f);
          float a = hash(i), b = hash(i + vec2(1.0, 0.0));
          float c = hash(i + vec2(0.0, 1.0)), d = hash(i + vec2(1.0, 1.0));
          return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
        }
        float fbm(vec2 p) {
          float v = 0.0, a = 0.5;
          for (int i = 0; i < 5; i++) {
            v += a * vnoise(p);
            p *= 2.03;
            a *= 0.5;
          }
          return v;
        }

        void main() {
          vec3 dir = normalize(vDir);
          float h = dir.y;

          // 基础渐变
          vec3 col;
          if (h > 0.0) {
            col = mix(uLow, uMid, smoothstep(0.0, 0.34, h));
            col = mix(col, uTop, smoothstep(0.28, 0.92, h));
          } else {
            col = mix(uLow * 0.96, uLow * 0.72, smoothstep(0.0, -0.28, h));
          }

          // 太阳
          float sd = dot(dir, normalize(uSunDir));
          float disc = smoothstep(1.0 - uSunSize, 1.0 - uSunSize * 0.5, sd);
          float halo = pow(max(sd, 0.0), 1100.0) * 0.32 + pow(max(sd, 0.0), 40.0) * 0.04 * (1.0 - uNight * 0.9);
          col += uSunColor * (disc * 1.15 + halo * (1.0 - uNight * 0.55)) * (1.0 - uNight * 0.75);

          // 夜里换月亮
          if (uNight > 0.35) {
            float md = pow(max(sd, 0.0), 4200.0);
            col += vec3(0.82, 0.88, 1.0) * md * 3.4 * uNight;
            // 星星
            if (h > 0.02) {
              vec3 dq = floor(dir * 210.0);
              float s = hash(dq.xy * 0.713 + dq.zz * 1.317);
              float twinkle = 0.6 + 0.4 * sin(uTime * 1.6 + s * 44.0);
              float star = step(0.9915, s) * twinkle;
              col += vec3(0.9, 0.94, 1.0) * star * uNight * smoothstep(0.02, 0.3, h) * 1.7;
            }
          }

          // 云：把方向投影到平面
          if (h > 0.015) {
            vec2 cp = dir.xz / (h + 0.16);
            float c = fbm(cp * 1.25 + vec2(uTime * 0.0055, uTime * 0.0032));
            float c2 = fbm(cp * 2.6 - vec2(uTime * 0.009, 0.0));
            float mask = smoothstep(0.52, 0.86, c * 0.72 + c2 * 0.34);
            mask *= smoothstep(0.015, 0.34, h);
            mask *= uCloud;
            vec3 cloudCol = mix(uCloudColor, uSunColor, pow(max(sd, 0.0), 3.0) * 0.5);
            cloudCol = mix(cloudCol, uCloudColor * 0.55, uNight * 0.7);
            col = mix(col, cloudCol, mask * 0.85);
          }

          // 地平线雾带
          col = mix(col, uLow, smoothstep(0.06, -0.06, h) * 0.55);

          gl_FragColor = vec4(col, 1.0);
        }
      `
    });

    this.mesh = new THREE.Mesh(geo, mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = -10;
  }

  setTimeOfDay(cfg) {
    const c = (hex) => new THREE.Color(hex).convertSRGBToLinear();
    this.uniforms.uTop.value.copy(c(cfg.sky.top));
    this.uniforms.uMid.value.copy(c(cfg.sky.mid));
    this.uniforms.uLow.value.copy(c(cfg.sky.low));
    this.uniforms.uSunColor.value.copy(c(cfg.sky.sun));

    // 连续时间：优先用插值后的太阳方向；老的四档配置仍可正常工作
    const p = cfg.sunDir || cfg.sun.pos;
    this.uniforms.uSunDir.value.set(p[0], p[1], p[2]).normalize();

    const night = cfg.night ?? (cfg.key === 'night' ? 1 : 0);
    const lerp = (a, b, t) => a + (b - a) * t;
    this.uniforms.uNight.value = night;
    this.uniforms.uSunSize.value = lerp(0.042, 0.03, night);
    this.uniforms.uCloud.value = lerp(0.44, 0.3, night);
    this.uniforms.uCloudColor.value.copy(
      new THREE.Color(0xfdfaf2).lerp(new THREE.Color(0x33425c), night).convertSRGBToLinear()
    );
  }

  update(dt, time) {
    this.uniforms.uTime.value = time;
    void dt;
  }
}
