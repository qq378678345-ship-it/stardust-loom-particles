// Three.js / WebGL2 渲染层：单 Points + 自定义顶点着色器的 6 万粒子，叠加 UnrealBloom 泛光。
// 形变与力场公式只在 GLSL 里写一次（LOOM_COMMON），主材质与「GPU 探针材质」共用，CPU 参考实现见 src/core。
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import type { Targets } from '../core/shapes';
import { FIELD_LIFT, FIELD_PUSH, FIELD_SIGMA, FIELD_SWIRL } from '../core/field';
import { MORPH_ARC, MORPH_LIFT, MORPH_ROT, MORPH_SPREAD } from '../core/morph';
import { generateSeeds, SHAPE_COUNT } from '../core/shapes';

export const PROBE_K = 32;
export const BLOOM = { strength: 0.42, radius: 0.42, threshold: 0.55 } as const;
export const POINT_SIZE = 38;
export const CLEAR_COLOR = 0x05060f;

const f = (x: number): string => (Number.isInteger(x) ? x.toFixed(1) : String(x));

/** 形变 + 力场公式（GLSL），数值常数由 TypeScript 常量注入，保证与 rules.md / CPU 参考同源。 */
export const LOOM_COMMON = /* glsl */ `
const float SPREAD = ${f(MORPH_SPREAD)};
const float ARC = ${f(MORPH_ARC)};
const float ROT = ${f(MORPH_ROT)};
const float LIFT = ${f(MORPH_LIFT)};
const float SIGMA = ${f(FIELD_SIGMA)};
const float FPUSH = ${f(FIELD_PUSH)};
const float FLIFT = ${f(FIELD_LIFT)};
const float FSWIRL = ${f(FIELD_SWIRL)};
const float PI = 3.141592653589793;
uniform float uFrom;
uniform float uTo;
uniform float uProgress;
uniform vec3 uField;
uniform float uFieldS;
float loomEase(vec4 sd) {
  float e = clamp((uProgress - sd.x * SPREAD) / (1.0 - SPREAD), 0.0, 1.0);
  return e * e * (3.0 - 2.0 * e);
}
vec3 loomMorph(vec3 A, vec3 B, vec4 sd) {
  float s = loomEase(sd);
  vec3 p = mix(A, B, s);
  float lift = sin(PI * s) * sd.y * ARC;
  float ang = lift * ROT;
  float ca = cos(ang);
  float sa = sin(ang);
  p = vec3(p.x * ca - p.z * sa, p.y + lift * LIFT, p.x * sa + p.z * ca);
  return p;
}
vec3 loomField(vec3 p, vec3 F, float S) {
  if (S <= 0.0001) return p;
  S = clamp(S, 0.0, 1.0);
  vec3 d = p - F;
  float r = sqrt(dot(d, d) + 1e-6);
  float g = exp(-dot(d, d) / (2.0 * SIGMA * SIGMA)) * S;
  vec3 q = p + (d / r) * (FPUSH * g);
  q.y += FLIFT * g;
  float a = FSWIRL * g;
  float c = cos(a);
  float s = sin(a);
  float dx = q.x - F.x;
  float dz = q.z - F.z;
  q.x = F.x + dx * c - dz * s;
  q.z = F.z + dx * s + dz * c;
  return q;
}
`;

export const MAIN_VERT = /* glsl */ `
attribute vec3 aP0;
attribute vec3 aP1;
attribute vec3 aP2;
attribute vec3 aP3;
attribute vec3 aC0;
attribute vec3 aC1;
attribute vec3 aC2;
attribute vec3 aC3;
attribute vec4 aSeed;
uniform float uTime;
uniform float uIdle;
uniform float uSize;
uniform float uDpr;
varying vec3 vColor;
varying float vFade;
vec3 getP(float k) {
  if (k < 0.5) return aP0;
  if (k < 1.5) return aP1;
  if (k < 2.5) return aP2;
  return aP3;
}
vec3 getC(float k) {
  if (k < 0.5) return aC0;
  if (k < 1.5) return aC1;
  if (k < 2.5) return aC2;
  return aC3;
}
void main() {
  vec3 A = getP(uFrom);
  vec3 B = getP(uTo);
  vec3 p = loomMorph(A, B, aSeed);
  p.x += sin(uTime * 0.7 + aSeed.w) * 0.035 * uIdle;
  p.y += cos(uTime * 0.53 + aSeed.w * 1.7) * 0.035 * uIdle;
  p = loomField(p, uField, uFieldS);
  float s = loomEase(aSeed);
  vec3 col = mix(getC(uFrom), getC(uTo), s);
  col *= 0.82 + 0.32 * aSeed.z;
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = clamp(uSize * aSeed.z * uDpr / max(1.0, -mv.z), 1.0, 26.0 * uDpr);
  vColor = col;
  vFade = 0.5 + 0.5 * (aSeed.z - 0.55) / 0.9;
}
`;

export const MAIN_FRAG = /* glsl */ `
varying vec3 vColor;
varying float vFade;
uniform float uGain;
void main() {
  vec2 c = gl_PointCoord - 0.5;
  float d2 = dot(c, c);
  if (d2 > 0.25) discard;
  float glow = smoothstep(0.25, 0.0, d2);
  float core = smoothstep(0.035, 0.0, d2);
  vec3 col = vColor * (0.05 + 0.30 * glow) * uGain + vec3(1.0) * core * 0.05 * uGain;
  gl_FragColor = vec4(col, (0.13 + 0.34 * glow) * vFade);
}
`;

export const PROBE_VERT = /* glsl */ `
attribute vec3 aP0;
attribute vec3 aP1;
attribute vec3 aP2;
attribute vec3 aP3;
attribute vec3 aC0;
attribute vec3 aC1;
attribute vec3 aC2;
attribute vec3 aC3;
attribute vec4 aSeed;
attribute float aIndex;
uniform float uK;
varying vec3 vPos;
vec3 getP(float k) {
  if (k < 0.5) return aP0;
  if (k < 1.5) return aP1;
  if (k < 2.5) return aP2;
  return aP3;
}
void main() {
  vec3 p = loomMorph(getP(uFrom), getP(uTo), aSeed);
  p = loomField(p, uField, uFieldS);
  vPos = p;
  gl_Position = vec4((aIndex + 0.5) / uK * 2.0 - 1.0, 0.0, 0.0, 1.0);
  gl_PointSize = 1.0;
}
`;

export const PROBE_FRAG = /* glsl */ `
varying vec3 vPos;
void main() {
  gl_FragColor = vec4(vPos, 1.0);
}
`;

function buildAttributes(targets: Targets, seeds: Float32Array, count: number, withIndex: boolean): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  // Three 需要名为 position 的属性来决定绘制数量；真实位置由 aP0..aP3 在着色器里选出
  g.setAttribute('position', new THREE.BufferAttribute(targets.pos[0].subarray(0, count * 3), 3));
  for (let s = 0; s < SHAPE_COUNT; s++) {
    g.setAttribute('aP' + s, new THREE.BufferAttribute(targets.pos[s].subarray(0, count * 3), 3));
    g.setAttribute('aC' + s, new THREE.BufferAttribute(targets.col[s].subarray(0, count * 3), 3));
  }
  g.setAttribute('aSeed', new THREE.BufferAttribute(seeds.subarray(0, count * 4), 4));
  if (withIndex) {
    const idx = new Float32Array(count);
    for (let i = 0; i < count; i++) idx[i] = i;
    g.setAttribute('aIndex', new THREE.BufferAttribute(idx, 1));
  }
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 12);
  return g;
}

export interface StageInfo {
  gpu: string;
  glVersion: string;
  maxPointSize: number;
  width: number;
  height: number;
  dpr: number;
  bloom: boolean;
}

export class Stage {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera: THREE.PerspectiveCamera;
  readonly composer: EffectComposer;
  readonly bloomPass: UnrealBloomPass;
  readonly gpu: string;
  private material: THREE.ShaderMaterial;
  private points: THREE.Points | null = null;
  private geometry: THREE.BufferGeometry | null = null;
  private probeMat: THREE.ShaderMaterial;
  private probeScene = new THREE.Scene();
  private probePoints: THREE.Points | null = null;
  private probeGeom: THREE.BufferGeometry | null = null;
  private probeRT: THREE.WebGLRenderTarget;
  private probeBuf = new Float32Array(PROBE_K * 4);
  private uniforms: Record<string, THREE.IUniform>;
  count: number;
  width = 1;
  height = 1;
  dpr = 1;
  bloomEnabled = true;

  constructor(canvas: HTMLCanvasElement, targets: Targets, seeds: Float32Array, count: number) {
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: false,
      alpha: false,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: true,
    });
    const gl = this.renderer.getContext();
    gl.getExtension('EXT_color_buffer_float');
    gl.getExtension('OES_texture_float_linear');
    const dbg = gl.getExtension('WEBGL_debug_renderer_info');
    this.gpu = String(dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER));
    this.renderer.setClearColor(CLEAR_COLOR, 1);
    this.count = count;

    this.camera = new THREE.PerspectiveCamera(42, 1, 0.1, 200);
    this.camera.position.set(0, 5, 17);
    this.camera.lookAt(0, 0, 0);

    this.uniforms = {
      uFrom: { value: 0 },
      uTo: { value: 1 },
      uProgress: { value: 0 },
      uField: { value: new THREE.Vector3(0, 0, 0) },
      uFieldS: { value: 0 },
      uTime: { value: 0 },
      uIdle: { value: 1 },
      uSize: { value: POINT_SIZE },
      uDpr: { value: 1 },
      uGain: { value: 1.0 },
    };

    this.material = new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      vertexShader: LOOM_COMMON + MAIN_VERT,
      fragmentShader: MAIN_FRAG,
      transparent: true,
      depthTest: false,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });

    this.probeMat = new THREE.ShaderMaterial({
      uniforms: {
        uFrom: this.uniforms.uFrom,
        uTo: this.uniforms.uTo,
        uProgress: this.uniforms.uProgress,
        uField: this.uniforms.uField,
        uFieldS: this.uniforms.uFieldS,
        uK: { value: PROBE_K },
      },
      vertexShader: LOOM_COMMON + PROBE_VERT,
      fragmentShader: PROBE_FRAG,
      depthTest: false,
      depthWrite: false,
    });

    this.probeRT = new THREE.WebGLRenderTarget(PROBE_K, 1, {
      type: THREE.FloatType,
      format: THREE.RGBAFormat,
      minFilter: THREE.NearestFilter,
      magFilter: THREE.NearestFilter,
      depthBuffer: false,
      stencilBuffer: false,
    });

    this.composer = new EffectComposer(this.renderer);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloomPass = new UnrealBloomPass(new THREE.Vector2(1, 1), BLOOM.strength, BLOOM.radius, BLOOM.threshold);
    this.composer.addPass(this.bloomPass);
    this.composer.addPass(new OutputPass());

    this.setTargets(targets, seeds, count);
  }

  /** 重建点云（换种子 / 换档）：旧 geometry 释放，新属性直接引用 targets 的切片。 */
  setTargets(targets: Targets, seeds: Float32Array, count: number): void {
    if (this.points) {
      this.scene.remove(this.points);
      this.geometry?.dispose();
    }
    if (this.probePoints) {
      this.probeScene.remove(this.probePoints);
      this.probeGeom?.dispose();
    }
    this.count = count;
    this.geometry = buildAttributes(targets, seeds, count, false);
    this.points = new THREE.Points(this.geometry, this.material);
    this.points.frustumCulled = false;
    this.scene.add(this.points);

    const pk = Math.min(PROBE_K, count);
    this.probeGeom = buildAttributes(targets, seeds, pk, true);
    this.probePoints = new THREE.Points(this.probeGeom, this.probeMat);
    this.probePoints.frustumCulled = false;
    this.probeScene.add(this.probePoints);
  }

  setMorph(from: number, to: number, progress: number): void {
    this.uniforms.uFrom.value = from;
    this.uniforms.uTo.value = to;
    this.uniforms.uProgress.value = progress;
  }

  setField(x: number, y: number, z: number, strength: number): void {
    (this.uniforms.uField.value as THREE.Vector3).set(x, y, z);
    this.uniforms.uFieldS.value = strength;
  }

  setTime(t: number, idle: boolean): void {
    this.uniforms.uTime.value = t;
    this.uniforms.uIdle.value = idle ? 1 : 0;
  }

  setBloom(on: boolean): void {
    this.bloomEnabled = on;
    this.bloomPass.enabled = on;
  }

  setSize(w: number, h: number, dpr: number): void {
    this.width = Math.max(1, Math.floor(w));
    this.height = Math.max(1, Math.floor(h));
    this.dpr = dpr;
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(this.width, this.height, false);
    this.composer.setPixelRatio(dpr);
    this.composer.setSize(this.width, this.height);
    this.bloomPass.resolution.set(this.width, this.height);
    this.camera.aspect = this.width / this.height;
    this.camera.updateProjectionMatrix();
    this.uniforms.uDpr.value = dpr;
  }

  /** 以给定轨道相机参数摆放相机（lookAt 原点）。 */
  placeCamera(eye: [number, number, number]): void {
    this.camera.position.set(eye[0], eye[1], eye[2]);
    this.camera.lookAt(0, 0, 0);
    this.camera.updateMatrixWorld();
  }

  render(): void {
    this.composer.render();
  }

  /**
   * GPU 探针：用与主场景相同的顶点着色器计算前 PROBE_K 个粒子（不动画抖动、不含力场以外的任何东西），
   * 位置写入 RGBA32F 渲染目标后回读为 [x,y,z] 数组；浮点渲染目标不可用或渲染失败时返回 null。
   */
  gpuProbe(): number[][] | null {
    if (!this.probePoints) return null;
    try {
      const prevTarget = this.renderer.getRenderTarget();
      const prevClear = this.renderer.getClearColor(new THREE.Color());
      const prevAlpha = this.renderer.getClearAlpha();
      this.renderer.setRenderTarget(this.probeRT);
      this.renderer.setClearColor(0x000000, 0);
      this.renderer.clear(true, false, false);
      this.renderer.render(this.probeScene, new THREE.Camera());
      this.renderer.readRenderTargetPixels(this.probeRT, 0, 0, PROBE_K, 1, this.probeBuf);
      this.renderer.setRenderTarget(prevTarget);
      this.renderer.setClearColor(prevClear, prevAlpha);
      const out: number[][] = [];
      for (let k = 0; k < PROBE_K; k++) out.push([this.probeBuf[k * 4], this.probeBuf[k * 4 + 1], this.probeBuf[k * 4 + 2]]);
      return out;
    } catch {
      return null;
    }
  }

  info(): StageInfo {
    const gl = this.renderer.getContext();
    return {
      gpu: this.gpu,
      glVersion: String(gl.getParameter(gl.VERSION)),
      maxPointSize: Number(gl.getParameter(gl.ALIASED_POINT_SIZE_RANGE)[1]),
      width: this.width,
      height: this.height,
      dpr: this.dpr,
      bloom: this.bloomEnabled,
    };
  }
}

/** 便捷函数：按 (count, seed) 生成属性数组（供 main 在换种子 / 换档时调用）。 */
export function seedsFor(count: number, seed: number): Float32Array {
  return generateSeeds(count, seed);
}
