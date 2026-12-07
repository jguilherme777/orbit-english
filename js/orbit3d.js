/* Cena 3D do sistema solar: Sol procedural, planetas por aba, asteroides,
   estrelas em camadas, câmera por curva e interação por hover. */

import * as THREE from '../vendor/three.module.js';
import { addTask, metrics } from './loop.js';
import { clamp, isLite, lerp, nextFrame, prefersReducedMotion } from './util.js';
import { getScrollState } from './scroll.js';
import { t } from './i18n.js';

const TAU = Math.PI * 2;
const UP = new THREE.Vector3(0, 1, 0);
const tmpPosition = new THREE.Vector3();
const tmpTarget = new THREE.Vector3();
const tmpDirection = new THREE.Vector3();
const tmpRight = new THREE.Vector3();
const tmpUp = new THREE.Vector3();
const IS_MOBILE = (window.matchMedia && window.matchMedia('(pointer: coarse)').matches) || window.innerWidth <= 820;
const WEAK_DEVICE = (navigator.hardwareConcurrency || 8) <= 4 || (navigator.deviceMemory || 8) <= 4;

/* Orçamentos de renderização. A qualidade só desce; nunca troca texturas
   ou reconstitui a cena, apenas pixel ratio e visibilidade de extras. */
const QUALITY = {
  high: {
    pixelRatio: Math.min(window.devicePixelRatio || 1, IS_MOBILE ? 1.5 : 2),
    stars: [700, 500, 300], asteroids: 400, clouds: true, atmospheres: true, warp: true, flyby: true,
  },
  medium: {
    pixelRatio: Math.min(window.devicePixelRatio || 1, IS_MOBILE ? 1.25 : 1.75),
    stars: [350, 150, 100], asteroids: 150, clouds: true, atmospheres: true, warp: true, flyby: true,
  },
  low: {
    pixelRatio: Math.min(window.devicePixelRatio || 1, 1.25),
    stars: [260, 200, 140], asteroids: 150, clouds: false, atmospheres: true, warp: false, flyby: false,
  },
  minimal: {
    pixelRatio: 1, stars: [300, 0, 0], asteroids: 0, clouds: false, atmospheres: false, warp: false, flyby: false,
  },
};
let qualityLevel = WEAK_DEVICE ? 'low' : (IS_MOBILE ? 'medium' : 'high');
let quality = QUALITY[qualityLevel];

const PLANETS = [
  { id: 'earth', section: 'visao-geral', nameKey: 'planet.earth', radius: 4.6, orbit: 120, angle: 0, texture: 'earth', clouds: true, night: true, atmosphere: 0x5fb7ff },
  { id: 'mars', section: 'flashcards', nameKey: 'planet.mars', radius: 3.1, orbit: 155, angle: 40, texture: 'mars', atmosphere: 0xff8a5c },
  { id: 'jupiter', section: 'plano', nameKey: 'planet.jupiter', radius: 11, orbit: 195, angle: 80, texture: 'jupiter', atmosphere: 0xffc98a },
  { id: 'mercury', section: 'pomodoro', nameKey: 'planet.mercury', radius: 2.2, orbit: 240, angle: 120, texture: 'mercury', atmosphere: 0xb8b3ad },
  { id: 'venus', section: 'fala-escrita', nameKey: 'planet.venus', radius: 4.2, orbit: 285, angle: 160, texture: 'venus', atmosphere: 0xffe0a0 },
  { id: 'uranus', section: 'tradutor', nameKey: 'planet.uranus', radius: 6.4, orbit: 330, angle: 200, texture: 'uranus', atmosphere: 0x9ff4ff },
  { id: 'saturn', section: 'biblioteca', nameKey: 'planet.saturn', radius: 9.2, orbit: 375, angle: 240, texture: 'saturn', rings: true, atmosphere: 0xffe2a8 },
  { id: 'neptune', section: 'configuracoes', nameKey: 'planet.neptune', radius: 6.1, orbit: 420, angle: 280, texture: 'neptune', atmosphere: 0x7aa8ff },
];

let renderer = null;
let scene = null;
let camera = null;
let raycaster = null;
let pointer = new THREE.Vector2(-10, -10);
let pointerActive = false;
let sun = null;
let sunLight = null;
let fillLight = null;
let reduced = false;

const MATERIAL_ASTEROID = new THREE.MeshStandardMaterial({
  color: 0x8d8478,
  roughness: 1,
  metalness: 0.05,
  flatShading: true,
  emissive: 0x2a231c,
  emissiveIntensity: 0.5,
});
let stars = [];
let asteroidBelt = null;
let planetGroups = [];
let planetMeshes = [];
let currentPlanet = null;
let hovered = false;
let hoverLabel = null;
let cameraCurve = null;
let targetCurve = null;
let cameraPoints = [];
let targetPoints = [];
let currentU = 0;
let targetU = 0;
let parallax = new THREE.Vector2();
let parallaxTarget = new THREE.Vector2();
let taskOff = null;
let resizeHandler = null;
let pointerHandler = null;
let themeHandler = null;
let langHandler = null;
let liteHandler = null;
let motionMedia = null;
let motionHandler = null;
let disposed = false;
let initializing = false;
let textures = [];
let materials = [];
let geometries = [];
let sprites = [];
let theme = 'dark';
let sunTime = 0;
let themeTarget = 0;
let themeBlend = 0;
let themeReady = false;
let sphereGeometry = null;
let flyby = null;
let warpGroup = null;
let warpMaterial = null;
let warp = 0;
let warpTarget = 0;
let warpUntil = 0;
let qualityTimer = 0;
let qualityCooldown = 0;
let frameAccum = 0;
let resizeTimer = 0;
let resizeObserver = null;
let warpHandler = null;
let contextLostHandler = null;
let flybyGroup = null;

/* --------------------------------------------------------------------------
   Ruído procedural e texturas
   -------------------------------------------------------------------------- */

function yieldToMain() {
  if (globalThis.scheduler?.yield) return globalThis.scheduler.yield();
  return new Promise((resolve) => setTimeout(resolve, 0));
}

function hash3(x, y, z) {
  let h = x * 374761393 + y * 668265263 + z * 2147483647;
  h = (h ^ (h >>> 13)) * 1274126177;
  h ^= h >>> 16;
  return ((h >>> 0) % 100000) / 100000;
}

function smooth(value) {
  return value * value * (3 - 2 * value);
}

function noise3(x, y, z) {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const zi = Math.floor(z);
  const xf = smooth(x - xi);
  const yf = smooth(y - yi);
  const zf = smooth(z - zi);
  const c000 = hash3(xi, yi, zi);
  const c100 = hash3(xi + 1, yi, zi);
  const c010 = hash3(xi, yi + 1, zi);
  const c110 = hash3(xi + 1, yi + 1, zi);
  const c001 = hash3(xi, yi, zi + 1);
  const c101 = hash3(xi + 1, yi, zi + 1);
  const c011 = hash3(xi, yi + 1, zi + 1);
  const c111 = hash3(xi + 1, yi + 1, zi + 1);
  const x00 = lerp(c000, c100, xf);
  const x10 = lerp(c010, c110, xf);
  const x01 = lerp(c001, c101, xf);
  const x11 = lerp(c011, c111, xf);
  return lerp(lerp(x00, x10, yf), lerp(x01, x11, yf), zf);
}

function fbm3(x, y, z, octaves = 4) {
  let value = 0;
  let amplitude = 0.5;
  let frequency = 1;
  let total = 0;
  for (let i = 0; i < octaves; i += 1) {
    value += noise3(x * frequency, y * frequency, z * frequency) * amplitude;
    total += amplitude;
    amplitude *= 0.5;
    frequency *= 2.03;
  }
  return value / total;
}

function mixColor(a, b, amount) {
  const t = clamp(amount, 0, 1);
  return [
    Math.round(lerp(a[0], b[0], t)),
    Math.round(lerp(a[1], b[1], t)),
    Math.round(lerp(a[2], b[2], t)),
  ];
}

function textureCanvas(width, height) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  return canvas;
}

function makeTexture(canvas, { repeat = false } = {}) {
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  if (repeat) {
    texture.wrapS = THREE.RepeatWrapping;
    texture.wrapT = THREE.ClampToEdgeWrapping;
  }
  textures.push(texture);
  return texture;
}

function planetPixel(type, u, v, lat, n1, n2, n3) {
  switch (type) {
    case 'earth': {
      const ice = Math.abs(lat) > 1.18 + n1 * 0.08;
      if (ice) return mixColor([228, 240, 252], [255, 255, 255], n2);
      const land = n1 * 0.68 + n2 * 0.32 > 0.545;
      if (!land) {
        const deep = mixColor([10, 37, 82], [20, 78, 132], n2);
        return mixColor(deep, [32, 108, 160], Math.max(0, n3 - 0.45) * 0.7);
      }
      const dry = n3 > 0.6;
      if (dry) return mixColor([116, 96, 54], [178, 148, 82], n2);
      return mixColor([34, 78, 48], [76, 124, 62], n2);
    }
    case 'mars': {
      const ice = Math.abs(lat) > 1.34 + n1 * 0.05;
      if (ice) return mixColor([236, 226, 214], [255, 250, 245], n2);
      const base = mixColor([132, 54, 32], [196, 98, 54], n1);
      const dark = n2 < 0.4 ? mixColor([78, 38, 30], [112, 58, 40], n3) : base;
      return mixColor(dark, [216, 138, 84], Math.max(0, n3 - 0.62) * 0.7);
    }
    case 'jupiter': {
      const band = Math.sin(lat * 16 + n1 * 2.8) * 0.5 + 0.5;
      const tone = mixColor([136, 92, 62], [224, 194, 154], band);
      const spotU = Math.min(Math.abs(u - 0.7), Math.abs(u - 1.7));
      const spot = Math.hypot(spotU * 2.1, (v - 0.63) * 5.2);
      if (spot < 0.22) return mixColor([160, 74, 52], [206, 108, 76], 1 - spot / 0.22);
      return mixColor(tone, [244, 224, 194], Math.max(0, n2 - 0.66) * 0.7);
    }
    case 'mercury': {
      const base = mixColor([96, 92, 88], [164, 158, 148], n1);
      const crater = n2 < 0.34 ? mixColor([58, 55, 53], [88, 82, 76], n3) : base;
      return mixColor(crater, [196, 190, 180], Math.max(0, n3 - 0.74) * 0.8);
    }
    case 'venus': {
      const swirl = Math.sin(lat * 7 + n1 * 6) * 0.5 + 0.5;
      return mixColor([204, 164, 96], [244, 220, 162], swirl * 0.7 + n2 * 0.3);
    }
    case 'uranus': {
      const band = Math.sin(lat * 10 + n1 * 1.6) * 0.5 + 0.5;
      return mixColor([128, 218, 222], [196, 244, 244], band * 0.6 + n2 * 0.4);
    }
    case 'saturn': {
      const band = Math.sin(lat * 13 + n1 * 2.2) * 0.5 + 0.5;
      return mixColor([188, 156, 98], [238, 214, 158], band * 0.7 + n2 * 0.3);
    }
    case 'neptune': {
      const band = Math.sin(lat * 9 + n1 * 2.6) * 0.5 + 0.5;
      const base = mixColor([24, 48, 116], [52, 92, 178], band * 0.7 + n2 * 0.3);
      const spot = Math.hypot((u - 0.35) * 1.8, (v - 0.6) * 5.6);
      if (spot < 0.2) return mixColor([14, 28, 78], [26, 48, 116], spot / 0.2);
      return base;
    }
    default:
      return [140, 140, 140];
  }
}

async function buildPlanetTexture(type, width, height) {
  const canvas = textureCanvas(width, height);
  const context = canvas.getContext('2d', { willReadFrequently: true });
  const image = context.createImageData(width, height);
  const data = image.data;
  const scale = type === 'jupiter' || type === 'saturn' ? 2.4 : type === 'earth' ? 2.9 : 3.4;
  // ~4k pixels por tarefa: mantém cada chunk abaixo de 50 ms mesmo com CPU 4x.
  const rowsPerChunk = Math.max(16, Math.floor(4096 / width));

  for (let y = 0; y < height; y += 1) {
    const v = (y + 0.5) / height;
    const lat = (v - 0.5) * Math.PI;
    const cosLat = Math.cos(lat);
    const sinLat = Math.sin(lat);
    for (let x = 0; x < width; x += 1) {
      const u = (x + 0.5) / width;
      const lon = u * TAU;
      const nx = Math.cos(lon) * cosLat;
      const ny = sinLat;
      const nz = Math.sin(lon) * cosLat;
      const n1 = fbm3(nx * scale + 1.7, ny * scale + 4.2, nz * scale + 2.3, 3);
      const n2 = fbm3(nx * scale * 2.4 - 2.1, ny * scale * 2.4 + 0.8, nz * scale * 2.4 + 5.4, 2);
      const n3 = fbm3(nx * scale * 5.1 + 3.3, ny * scale * 5.1 - 1.4, nz * scale * 5.1 + 2.7, 2);
      const rgb = planetPixel(type, u, v, lat, n1, n2, n3);
      const index = (y * width + x) * 4;
      data[index] = rgb[0];
      data[index + 1] = rgb[1];
      data[index + 2] = rgb[2];
      data[index + 3] = 255;
    }
    if ((y + 1) % rowsPerChunk === 0 && y + 1 < height) {
      await yieldToMain();
      if (disposed) return canvas;
    }
  }
  context.putImageData(image, 0, 0);

  if (type === 'mercury' || type === 'mars') {
    const craters = type === 'mercury' ? 90 : 38;
    for (let i = 0; i < craters; i += 1) {
      const cx = Math.random() * width;
      const cy = height * (0.12 + Math.random() * 0.76);
      const radius = 2 + Math.random() * (type === 'mercury' ? 10 : 6);
      const shade = type === 'mercury' ? 'rgba(44,42,40,0.32)' : 'rgba(88,42,30,0.26)';
      const light = type === 'mercury' ? 'rgba(214,208,198,0.2)' : 'rgba(236,168,120,0.18)';
      context.beginPath();
      context.arc(cx, cy, radius, 0, TAU);
      context.fillStyle = shade;
      context.fill();
      context.beginPath();
      context.arc(cx - radius * 0.18, cy - radius * 0.2, radius * 0.82, 0, TAU);
      context.fillStyle = light;
      context.fill();
    }
  }

  return canvas;
}

async function buildCloudTexture(width, height) {
  const canvas = textureCanvas(width, height);
  const context = canvas.getContext('2d', { willReadFrequently: true });
  const image = context.createImageData(width, height);
  const data = image.data;
  const rowsPerChunk = Math.max(16, Math.floor(4096 / width));
  for (let y = 0; y < height; y += 1) {
    const v = (y + 0.5) / height;
    const lat = (v - 0.5) * Math.PI;
    const cosLat = Math.cos(lat);
    const sinLat = Math.sin(lat);
    for (let x = 0; x < width; x += 1) {
      const u = (x + 0.5) / width;
      const lon = u * TAU;
      const nx = Math.cos(lon) * cosLat;
      const ny = sinLat;
      const nz = Math.sin(lon) * cosLat;
      const n = fbm3(nx * 4.6 + 8.3, ny * 4.6 - 3.1, nz * 4.6 + 5.7, 3);
      const index = (y * width + x) * 4;
      data[index] = 255;
      data[index + 1] = 255;
      data[index + 2] = 255;
      data[index + 3] = n > 0.55 ? Math.round(clamp((n - 0.55) * 480, 0, 235)) : 0;
    }
    if ((y + 1) % rowsPerChunk === 0 && y + 1 < height) {
      await yieldToMain();
      if (disposed) return canvas;
    }
  }
  context.putImageData(image, 0, 0);
  return canvas;
}

function buildNightTexture(width, height, landCanvas) {
  const canvas = textureCanvas(width, height);
  const context = canvas.getContext('2d');
  context.fillStyle = '#000';
  context.fillRect(0, 0, width, height);
  const land = landCanvas.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, width, height).data;
  for (let i = 0; i < 420; i += 1) {
    const x = Math.floor(Math.random() * width);
    const y = Math.floor(height * (0.18 + Math.random() * 0.64));
    const index = (y * width + x) * 4;
    if (land[index] < 60 || land[index + 1] < 60) continue;
    if (Math.random() > 0.7) continue;
    const size = Math.random() < 0.16 ? 2 : 1;
    context.fillStyle = Math.random() < 0.3 ? 'rgba(255,240,180,0.9)' : 'rgba(255,190,110,0.85)';
    context.fillRect(x, y, size, size);
  }
  return canvas;
}

/* --------------------------------------------------------------------------
   Shaders
   -------------------------------------------------------------------------- */

const SUN_VERTEX = `
  varying vec3 vPos;
  varying vec3 vNormal;
  varying vec3 vView;
  void main() {
    vPos = position;
    vNormal = normalize(normalMatrix * normal);
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    vView = -mv.xyz;
    gl_Position = projectionMatrix * mv;
  }
`;

const SUN_FRAGMENT = `
  precision highp float;
  uniform float uTime;
  uniform vec3 uDeep;
  uniform vec3 uMid;
  uniform vec3 uHot;
  varying vec3 vPos;
  varying vec3 vNormal;
  varying vec3 vView;

  float hash(vec3 p) {
    p = fract(p * 0.3183099 + 0.1);
    p *= 17.0;
    return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
  }

  float noise(vec3 x) {
    vec3 i = floor(x);
    vec3 f = fract(x);
    f = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(mix(hash(i + vec3(0,0,0)), hash(i + vec3(1,0,0)), f.x),
          mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),
      mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x),
          mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y), f.z);
  }

  float fbm(vec3 p) {
    float value = 0.0;
    float amp = 0.5;
    for (int i = 0; i < 5; i++) {
      value += noise(p) * amp;
      p *= 2.04;
      amp *= 0.5;
    }
    return value;
  }

  void main() {
    vec3 p = normalize(vPos);
    float t = uTime;
    float n = fbm(p * 3.2 + vec3(0.0, t * 0.035, 0.0));
    float n2 = fbm(p * 7.5 - vec3(t * 0.02, 0.0, t * 0.015));
    float n3 = fbm(p * 16.0 + vec3(t * 0.01, t * 0.02, 0.0));
    float heat = smoothstep(0.22, 0.86, n * 0.65 + n2 * 0.35);
    float flare = smoothstep(0.72, 0.96, n2 * 0.7 + n3 * 0.3);
    vec3 color = mix(uDeep, uMid, heat);
    color = mix(color, uHot, flare * 0.9);
    float spots = smoothstep(0.2, 0.05, n2) * 0.35;
    color *= 1.0 - spots;
    float rim = pow(1.0 - max(dot(normalize(vNormal), normalize(vView)), 0.0), 2.2);
    color += uMid * rim * 0.55;
    gl_FragColor = vec4(color, 1.0);
  }
`;

const ATMOSPHERE_VERTEX = `
  varying vec3 vNormal;
  varying vec3 vView;
  void main() {
    vNormal = normalize(normalMatrix * normal);
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    vView = normalize(-mv.xyz);
    gl_Position = projectionMatrix * mv;
  }
`;

const ATMOSPHERE_FRAGMENT = `
  precision highp float;
  uniform vec3 uColor;
  uniform float uOpacity;
  varying vec3 vNormal;
  varying vec3 vView;
  void main() {
    float rim = pow(1.0 - max(dot(normalize(vNormal), normalize(vView)), 0.0), 3.0);
    gl_FragColor = vec4(uColor, rim * uOpacity);
  }
`;

const RING_VERTEX = `
  varying float vRadial;
  varying vec3 vWorld;
  uniform float uInner;
  uniform float uOuter;
  void main() {
    vRadial = (length(position.xy) - uInner) / max(0.001, uOuter - uInner);
    vec4 world = modelMatrix * vec4(position, 1.0);
    vWorld = world.xyz;
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`;

const RING_FRAGMENT = `
  precision highp float;
  uniform vec3 uPlanet;
  uniform float uRadius;
  uniform float uOpacity;
  uniform vec3 uLight;
  uniform vec3 uDark;
  varying float vRadial;
  varying vec3 vWorld;

  void main() {
    float radial = clamp(vRadial, 0.0, 1.0);
    float bands = sin(radial * 38.0) * 0.5 + 0.5;
    bands *= 0.65 + 0.35 * sin(radial * 13.0 + 1.4);
    float edge = smoothstep(0.0, 0.08, radial) * (1.0 - smoothstep(0.86, 1.0, radial));
    float gap = (1.0 - smoothstep(0.0, 0.035, abs(radial - 0.62))) * 0.85;
    float alpha = edge * (0.28 + bands * 0.5) * (1.0 - gap) * uOpacity;

    vec3 ray = normalize(vWorld);
    float t = dot(uPlanet, ray);
    float dist = length(uPlanet - ray * t);
    float shadow = 1.0;
    if (t > 0.0 && t < length(vWorld) && dist < uRadius * 1.06) {
      shadow = smoothstep(uRadius * 1.06, uRadius * 0.82, dist);
      shadow = mix(1.0, 0.24, shadow);
    }
    vec3 color = mix(uDark, uLight, bands) * shadow;
    gl_FragColor = vec4(color, alpha);
  }
`;

/* --------------------------------------------------------------------------
   Construção da cena
   -------------------------------------------------------------------------- */

function makeSpriteTexture(inner, outer) {
  const canvas = textureCanvas(256, 256);
  const context = canvas.getContext('2d');
  const gradient = context.createRadialGradient(128, 128, 0, 128, 128, 128);
  gradient.addColorStop(0, inner);
  gradient.addColorStop(0.28, outer);
  gradient.addColorStop(1, 'rgba(0,0,0,0)');
  context.fillStyle = gradient;
  context.fillRect(0, 0, 256, 256);
  return makeTexture(canvas);
}

function buildSun() {
  const group = new THREE.Group();
  const material = new THREE.ShaderMaterial({
    vertexShader: SUN_VERTEX,
    fragmentShader: SUN_FRAGMENT,
    uniforms: {
      uTime: { value: 0 },
      uDeep: { value: new THREE.Color('#ff4b00') },
      uMid: { value: new THREE.Color('#ff9b2f') },
      uHot: { value: new THREE.Color('#fff2c4') },
    },
  });
  const core = new THREE.Mesh(sphereGeometry, material);
  core.name = 'sun-core';
  core.scale.setScalar(26);
  group.add(core);
  materials.push(material);

  const innerTexture = makeSpriteTexture('rgba(255,250,225,1)', 'rgba(255,154,44,0.9)');
  const outerTexture = makeSpriteTexture('rgba(255,186,86,0.65)', 'rgba(255,104,20,0.24)');
  const inner = new THREE.Sprite(new THREE.SpriteMaterial({
    map: innerTexture, color: 0xffffff, transparent: true, opacity: 0.95,
    blending: THREE.AdditiveBlending, depthWrite: false,
  }));
  inner.scale.setScalar(86);
  inner.name = 'sun-inner-glow';
  group.add(inner);
  sprites.push(inner);
  materials.push(inner.material);

  const outer = new THREE.Sprite(new THREE.SpriteMaterial({
    map: outerTexture, color: 0xffffff, transparent: true, opacity: 0.6,
    blending: THREE.AdditiveBlending, depthWrite: false,
  }));
  outer.scale.setScalar(210);
  outer.name = 'sun-outer-glow';
  group.add(outer);
  sprites.push(outer);
  materials.push(outer.material);

  const flareTexture = makeSpriteTexture('rgba(255,235,190,0.9)', 'rgba(255,130,40,0.45)');
  for (let i = 0; i < 7; i += 1) {
    const flare = new THREE.Sprite(new THREE.SpriteMaterial({
      map: flareTexture, color: 0xffd08a, transparent: true, opacity: 0.22,
      blending: THREE.AdditiveBlending, depthWrite: false,
    }));
    const angle = (i / 7) * TAU;
    flare.position.set(Math.cos(angle) * 21, Math.sin(angle * 1.3) * 9, Math.sin(angle) * 21);
    flare.scale.setScalar(14 + i * 2);
    flare.userData.phase = i * 1.7;
    group.add(flare);
    sprites.push(flare);
    materials.push(flare.material);
  }

  sunLight = new THREE.PointLight(0xffd7a0, 3.6, 0, 0);
  sunLight.name = 'sun-light';
  group.add(sunLight);

  group.position.set(0, 0, 0);
  scene.add(group);
  return { group, core, material, inner, outer };
}

async function buildPlanet(config, index) {
  const group = new THREE.Group();
  const angle = (config.angle / 180) * Math.PI;
  group.position.set(Math.cos(angle) * config.orbit, 0, Math.sin(angle) * config.orbit);
  group.rotation.z = index === 6 ? 0.24 : index === 5 ? 1.2 : 0.03;

  const baseWidth = config.id === 'earth' || config.id === 'jupiter' || config.id === 'saturn' ? 512 : 256;
  const textureScale = IS_MOBILE
    ? (qualityLevel === 'high' ? 0.5 : 0.4)
    : (qualityLevel === 'high' ? 1 : qualityLevel === 'medium' ? 0.75 : 0.5);
  const textureWidth = Math.max(96, Math.round(baseWidth * textureScale));
  const textureHeight = Math.max(48, Math.round(textureWidth / 2));
  const mapCanvas = await buildPlanetTexture(config.texture, textureWidth, textureHeight);
  if (disposed) return null;
  const map = makeTexture(mapCanvas);
  map.wrapS = THREE.RepeatWrapping;
  map.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const material = new THREE.MeshStandardMaterial({
    map,
    roughness: 0.92,
    metalness: 0.02,
    emissive: new THREE.Color(0x000000),
    emissiveIntensity: 0,
  });
  materials.push(material);

  const mesh = new THREE.Mesh(sphereGeometry, material);
  mesh.name = `planet-${config.id}`;
  mesh.userData.planet = config;
  mesh.userData.baseScale = 1;
  mesh.scale.setScalar(config.radius);
  group.add(mesh);

  if (config.night && !IS_MOBILE && qualityLevel !== 'low' && qualityLevel !== 'minimal') {
    const nightCanvas = buildNightTexture(textureWidth, textureHeight, mapCanvas);
    const nightMap = makeTexture(nightCanvas);
    material.emissiveMap = nightMap;
    material.emissive = new THREE.Color(0xffc76e);
    material.emissiveIntensity = 0.5;
    material.needsUpdate = true;
  }

  if (config.clouds && !IS_MOBILE && quality.clouds) {
    const cloudCanvas = await buildCloudTexture(textureWidth, textureHeight);
    if (disposed) return null;
    const cloudMap = makeTexture(cloudCanvas);
    cloudMap.wrapS = THREE.RepeatWrapping;
    const cloudMaterial = new THREE.MeshStandardMaterial({
      map: cloudMap,
      transparent: true,
      opacity: 0.78,
      depthWrite: false,
      roughness: 1,
      metalness: 0,
    });
    const clouds = new THREE.Mesh(sphereGeometry, cloudMaterial);
    clouds.name = 'earth-clouds';
    clouds.scale.setScalar(config.radius * 1.012);
    group.add(clouds);
    group.userData.clouds = clouds;
    materials.push(cloudMaterial);
  }

  if (config.atmosphere) {
    const atmosphereMaterial = new THREE.ShaderMaterial({
      vertexShader: ATMOSPHERE_VERTEX,
      fragmentShader: ATMOSPHERE_FRAGMENT,
      uniforms: {
        uColor: { value: new THREE.Color(config.atmosphere) },
        uOpacity: { value: config.id === 'earth' ? 0.9 : 0.5 },
      },
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.FrontSide,
    });
    const atmosphere = new THREE.Mesh(sphereGeometry, atmosphereMaterial);
    atmosphere.scale.setScalar(config.radius * 1.045);
    atmosphere.name = 'planet-atmosphere';
    group.add(atmosphere);
    group.userData.atmosphere = atmosphere;
    materials.push(atmosphereMaterial);
  }

  if (config.rings) {
    const ringGeometry = new THREE.RingGeometry(config.radius * 1.42, config.radius * 2.35, 160, 4);
    const ringMaterial = new THREE.ShaderMaterial({
      vertexShader: RING_VERTEX,
      fragmentShader: RING_FRAGMENT,
      uniforms: {
        uPlanet: { value: group.position.clone() },
        uRadius: { value: config.radius },
        uOpacity: { value: 0.92 },
        uLight: { value: new THREE.Color('#f5dfae') },
        uDark: { value: new THREE.Color('#7e6642') },
        uInner: { value: config.radius * 1.42 },
        uOuter: { value: config.radius * 2.35 },
      },
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const rings = new THREE.Mesh(ringGeometry, ringMaterial);
    rings.rotation.x = -Math.PI / 2 + 0.28;
    rings.rotation.z = 0.14;
    rings.name = 'saturn-rings';
    group.add(rings);
    geometries.push(ringGeometry);
    materials.push(ringMaterial);
  }

  const orbitPoints = [];
  for (let i = 0; i <= 180; i += 1) {
    const a = (i / 180) * TAU;
    orbitPoints.push(new THREE.Vector3(Math.cos(a) * config.orbit, 0, Math.sin(a) * config.orbit));
  }
  const orbitGeometry = new THREE.BufferGeometry().setFromPoints(orbitPoints);
  const orbitMaterial = new THREE.LineBasicMaterial({
    color: 0x8b7cff, transparent: true, opacity: 0.1, depthWrite: false,
  });
  const orbit = new THREE.LineLoop(orbitGeometry, orbitMaterial);
  orbit.userData.planetId = config.id;
  scene.add(orbit);
  geometries.push(orbitGeometry);
  materials.push(orbitMaterial);

  scene.add(group);
  return { group, mesh, config, clouds: group.userData.clouds || null, atmosphere: group.userData.atmosphere || null, orbit };
}

function buildAsteroids() {
  const count = Math.max(1, quality.asteroids);
  const geometry = new THREE.IcosahedronGeometry(0.55, 0);
  const material = MATERIAL_ASTEROID;
  const mesh = new THREE.InstancedMesh(geometry, material, count);
  mesh.name = 'asteroid-belt';
  mesh.userData.maxCount = count;
  const dummy = new THREE.Object3D();
  const color = new THREE.Color();
  for (let i = 0; i < count; i += 1) {
    const angle = Math.random() * TAU;
    const radius = 168 + Math.random() * 18;
    const y = (Math.random() - 0.5) * 9;
    const scale = 0.28 + Math.random() * 1.3;
    dummy.position.set(Math.cos(angle) * radius, y, Math.sin(angle) * radius);
    dummy.rotation.set(Math.random() * TAU, Math.random() * TAU, Math.random() * TAU);
    dummy.scale.setScalar(scale);
    dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);
    color.setHSL(0.08 + Math.random() * 0.04, 0.18 + Math.random() * 0.18, 0.28 + Math.random() * 0.22);
    mesh.setColorAt(i, color);
  }
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  scene.add(mesh);
  geometries.push(geometry);
  return mesh;
}

function buildStars() {
  const layers = [
    { count: quality.stars[0], radius: 720, size: 1.4, opacity: 0.8, color: 0xffffff },
    { count: quality.stars[1], radius: 1100, size: 2.1, opacity: 0.55, color: 0x9fb6ff },
    { count: quality.stars[2], radius: 1500, size: 3.0, opacity: 0.35, color: 0xffd9a0 },
  ];
  for (const layer of layers) {
    if (layer.count <= 0) continue;
    const positions = new Float32Array(layer.count * 3);
    for (let i = 0; i < layer.count; i += 1) {
      const theta = Math.random() * TAU;
      const phi = Math.acos(2 * Math.random() - 1);
      const radius = layer.radius * (0.85 + Math.random() * 0.3);
      positions[i * 3] = Math.sin(phi) * Math.cos(theta) * radius;
      positions[i * 3 + 1] = Math.cos(phi) * radius;
      positions[i * 3 + 2] = Math.sin(phi) * Math.sin(theta) * radius;
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const material = new THREE.PointsMaterial({
      color: layer.color,
      size: layer.size,
      sizeAttenuation: true,
      transparent: true,
      opacity: layer.opacity,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const points = new THREE.Points(geometry, material);
    points.name = 'stars';
    points.userData.baseCount = layer.count;
    points.userData.baseOpacity = layer.opacity;
    points.userData.phase = Math.random() * TAU;
    scene.add(points);
    geometries.push(geometry);
    materials.push(material);
    stars.push(points);
  }
}

function buildNebula() {
  const texture = makeSpriteTexture('rgba(139,124,255,0.35)', 'rgba(79,209,255,0.12)');
  for (let i = 0; i < 3; i += 1) {
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({
      map: texture,
      color: i === 0 ? 0x8b7cff : i === 1 ? 0x4fd1ff : 0xff9a6b,
      transparent: true,
      opacity: 0.1,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }));
    const angle = i * 2.2 + 0.6;
    sprite.position.set(Math.cos(angle) * 620, (i - 1) * 140, Math.sin(angle) * 620);
    sprite.scale.setScalar(520 + i * 160);
    scene.add(sprite);
    sprites.push(sprite);
    materials.push(sprite.material);
  }
}

function buildFlyby() {
  if (!camera) return;
  flybyGroup = new THREE.Group();
  flybyGroup.name = 'flyby-planets';
  const configs = [
    { color: 0x8f7dff, radius: 1.15, x: -47, y: 13, z: -78, phase: 0.4 },
    { color: 0x63d8ff, radius: 0.8, x: 48, y: -11, z: -92, phase: 2.2 },
  ];
  flyby = configs.map((config) => {
    const material = new THREE.MeshStandardMaterial({
      color: config.color,
      emissive: config.color,
      emissiveIntensity: 0.55,
      roughness: 1,
      metalness: 0,
    });
    materials.push(material);
    const mesh = new THREE.Mesh(sphereGeometry, material);
    mesh.scale.setScalar(config.radius);
    mesh.position.set(config.x, config.y, config.z);
    mesh.userData = config;
    flybyGroup.add(mesh);
    return mesh;
  });
  camera.add(flybyGroup);
}

function buildWarp() {
  if (!camera) return;
  const count = 180;
  const positions = new Float32Array(count * 6);
  for (let i = 0; i < count; i += 1) {
    const angle = Math.random() * TAU;
    const radius = 7 + Math.random() * 36;
    const x = Math.cos(angle) * radius;
    const y = Math.sin(angle) * radius;
    const z = -8 - Math.random() * 86;
    const length = 2 + Math.random() * 11;
    positions[i * 6] = x;
    positions[i * 6 + 1] = y;
    positions[i * 6 + 2] = z;
    positions[i * 6 + 3] = x;
    positions[i * 6 + 4] = y;
    positions[i * 6 + 5] = z - length;
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  warpMaterial = new THREE.LineBasicMaterial({
    color: 0xa8dcff,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  warpGroup = new THREE.LineSegments(geometry, warpMaterial);
  warpGroup.name = 'warp-streaks';
  warpGroup.frustumCulled = false;
  warpGroup.visible = false;
  camera.add(warpGroup);
  geometries.push(geometry);
  materials.push(warpMaterial);
}

function applyQuality(level, { force = false } = {}) {
  if (!QUALITY[level] || (!force && level === qualityLevel)) return;
  qualityLevel = level;
  quality = QUALITY[level];
  metrics.quality = level;
  metrics.pixelRatio = quality.pixelRatio;
  if (renderer) {
    renderer.setPixelRatio(quality.pixelRatio);
    renderer.setSize(window.innerWidth, window.innerHeight, false);
  }
  stars.forEach((points, index) => {
    const cap = Math.min(points.userData.baseCount || 0, quality.stars[index] || 0);
    points.geometry.setDrawRange(0, cap);
    points.visible = cap > 0;
  });
  if (asteroidBelt) {
    const cap = Math.min(asteroidBelt.userData.maxCount || 0, quality.asteroids);
    asteroidBelt.count = cap;
    asteroidBelt.visible = cap > 0;
  }
  for (const item of planetGroups) {
    if (item.clouds) item.clouds.visible = quality.clouds;
    if (item.atmosphere) item.atmosphere.visible = quality.atmospheres;
  }
  if (flybyGroup) flybyGroup.visible = quality.flyby && !reduced;
  if (warpGroup) warpGroup.visible = quality.warp && warp > 0.01;
  qualityTimer = 0;
}

function maybeAdaptQuality(delta) {
  if (!renderer || qualityLevel === 'minimal') return;
  if (qualityCooldown > 0) {
    qualityCooldown -= delta;
    return;
  }
  const fps = metrics.fps;
  if (fps < 30) qualityTimer += delta * 2;
  else if (fps < 45) qualityTimer += delta;
  else qualityTimer = Math.max(0, qualityTimer - delta * 0.6);
  if (qualityTimer < 2) return;
  const order = ['high', 'medium', 'low', 'minimal'];
  const next = order[Math.min(order.length - 1, order.indexOf(qualityLevel) + 1)];
  applyQuality(next);
  qualityCooldown = 3;
  if (location.search.includes('debug')) console.info('[orbit] quality', next, 'fps', fps);
}

function applyThemeBlend() {
  if (!renderer) return;
  renderer.toneMappingExposure = lerp(1.02, 1.12, themeBlend);
  if (sunLight) sunLight.intensity = lerp(3.7, 3.1, themeBlend);
  if (fillLight) fillLight.intensity = lerp(0.55, 0.85, themeBlend);
  if (sun?.inner) sun.inner.material.opacity = lerp(0.95, 0.6, themeBlend);
  if (sun?.outer) sun.outer.material.opacity = lerp(0.6, 0.3, themeBlend);
}

function buildCameraPath() {
  cameraPoints = [];
  targetPoints = [];
  for (const item of planetGroups) {
    const planet = item.group.position;
    const outward = planet.clone().normalize();
    const tangent = new THREE.Vector3().crossVectors(UP, outward).normalize();
    const extent = item.config.radius * (item.config.rings ? 2.35 : 1.08);
    const distance = extent * 4.6 + 34;
    const cameraPoint = planet.clone()
      .add(outward.clone().multiplyScalar(distance * 0.92))
      .add(tangent.clone().multiplyScalar(distance * 0.34))
      .add(UP.clone().multiplyScalar(distance * 0.16));
    const targetPoint = planet.clone().add(tangent.clone().multiplyScalar(item.config.radius * 0.1));
    cameraPoints.push(cameraPoint);
    targetPoints.push(targetPoint);
  }
  cameraCurve = new THREE.CatmullRomCurve3(cameraPoints, false, 'centripetal', 0.5);
  targetCurve = new THREE.CatmullRomCurve3(targetPoints, false, 'centripetal', 0.5);
  currentU = 0;
  targetU = 0;
  const first = cameraCurve.getPoint(0);
  camera.position.copy(first);
  camera.lookAt(targetCurve.getPoint(0));
}

async function buildScene() {
  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(42, window.innerWidth / window.innerHeight, 0.1, 4000);
  camera.position.set(150, 30, 20);
  scene.add(camera);

  fillLight = new THREE.PointLight(0xbfd4ff, 0.55, 0, 0);
  fillLight.position.set(0, 8, 12);
  camera.add(fillLight);

  const ambient = new THREE.AmbientLight(0x8899cc, 0.3);
  scene.add(ambient);

  // Uma única esfera de 1 unidade, reutilizada por Sol, planetas, nuvens e atmosferas.
  const segments = qualityLevel === 'high' ? [64, 48] : [48, 32];
  sphereGeometry = new THREE.SphereGeometry(1, segments[0], segments[1]);
  geometries.push(sphereGeometry);

  sun = buildSun();
  await nextFrame();
  if (disposed) return;
  planetGroups = [];
  for (let index = 0; index < PLANETS.length; index += 1) {
    const planet = await buildPlanet(PLANETS[index], index);
    if (disposed || !planet) return;
    planetGroups.push(planet);
    // Um planeta por frame: o build nunca vira uma tarefa longa.
    await nextFrame();
    if (disposed) return;
  }
  planetMeshes = planetGroups.map((item) => item.mesh);
  asteroidBelt = buildAsteroids();
  await nextFrame();
  if (disposed) return;
  buildStars();
  await nextFrame();
  if (disposed) return;
  buildNebula();
  await nextFrame();
  if (disposed) return;
  buildCameraPath();
  await nextFrame();
  if (disposed) return;
  buildFlyby();
  buildWarp();
  applyQuality(qualityLevel, { force: true });
  qualityCooldown = 4;

  raycaster = new THREE.Raycaster();
  hoverLabel = document.createElement('div');
  hoverLabel.className = 'planet-label';
  hoverLabel.hidden = true;
  document.body.append(hoverLabel);
  currentPlanet = planetGroups[0];
  updateTheme(theme);
}

/* --------------------------------------------------------------------------
   Interação, tema e ciclo de vida
   -------------------------------------------------------------------------- */

function updateHoverLabel() {
  if (!hoverLabel) return;
  if (!hovered || !currentPlanet) {
    hoverLabel.hidden = true;
    return;
  }
  hoverLabel.hidden = false;
  hoverLabel.textContent = t(currentPlanet.config.nameKey);
  const x = ((pointer.x + 1) / 2) * window.innerWidth + 18;
  const y = ((1 - pointer.y) / 2) * window.innerHeight - 44;
  hoverLabel.style.left = `${clamp(x, 8, window.innerWidth - 150)}px`;
  hoverLabel.style.top = `${clamp(y, 8, window.innerHeight - 40)}px`;
}

function updateHover() {
  if (!raycaster || !currentPlanet || !pointerActive) {
    if (hovered) {
      hovered = false;
      if (currentPlanet) currentPlanet.mesh.scale.setScalar(currentPlanet.config.radius);
      updateHoverLabel();
    }
    return;
  }
  raycaster.setFromCamera(pointer, camera);
  const hit = raycaster.intersectObject(currentPlanet.mesh, false)[0];
  const next = Boolean(hit);
  if (next !== hovered) {
    hovered = next;
    document.body.classList.toggle('planet-hover', hovered);
    updateHoverLabel();
  }
  const scale = currentPlanet.config.radius * (hovered ? 1.035 : 1);
  const nextScale = lerp(currentPlanet.mesh.scale.x, scale, 0.16);
  currentPlanet.mesh.scale.setScalar(nextScale);
  if (currentPlanet.mesh.material?.emissive) {
    const base = currentPlanet.config.night ? 0.5 : 0;
    currentPlanet.mesh.material.emissiveIntensity = lerp(currentPlanet.mesh.material.emissiveIntensity, hovered ? base + 0.22 : base, 0.14);
  }
}

function updateTheme(next) {
  theme = next === 'light' ? 'light' : 'dark';
  themeTarget = theme === 'light' ? 1 : 0;
  if (!renderer) return;
  if (!themeReady) {
    themeBlend = themeTarget;
    themeReady = true;
  }
  applyThemeBlend();
  if (hoverLabel) hoverLabel.classList.toggle('light', theme === 'light');
}

function setThemeFromDom() {
  updateTheme(document.documentElement.dataset.theme || 'dark');
}

function tick(time, rawDelta) {
  if (!renderer || !scene || !camera) return;
  // Em telas pequenas ou com movimento reduzido, a cena de fundo roda a 30/24 fps.
  frameAccum += rawDelta;
  const frameCap = reduced ? 1 / 24 : (IS_MOBILE || qualityLevel === 'low' || qualityLevel === 'minimal') ? 1 / 30 : 0;
  if (frameCap && frameAccum < frameCap) return;
  const delta = frameCap ? Math.min(0.1, frameAccum) : rawDelta;
  frameAccum = 0;
  const speed = reduced ? 0.16 : 1;
  themeBlend += (themeTarget - themeBlend) * (1 - Math.exp(-4.5 * delta));
  if (Math.abs(themeTarget - themeBlend) > 0.001) applyThemeBlend();

  sunTime += delta * speed;
  if (sun?.material) sun.material.uniforms.uTime.value = sunTime;
  if (sun?.group) {
    sun.group.rotation.y += delta * 0.008 * speed;
    if (sunLight) sunLight.intensity = lerp(3.7, 3.1, themeBlend) + Math.sin(time * 1.4) * 0.12 + Math.sin(time * 3.7) * 0.05;
    if (sun.inner) {
      sun.inner.scale.setScalar(86 + Math.sin(time * 0.9) * 1.6);
      sun.inner.material.rotation = time * 0.02 * speed;
    }
    if (sun.outer) {
      sun.outer.scale.setScalar(210 + Math.sin(time * 0.6 + 1.2) * 3);
      sun.outer.material.rotation = -time * 0.012 * speed;
    }
    for (const flare of sprites) {
      if (!flare.userData.phase) continue;
      const pulse = 0.5 + 0.5 * Math.sin(time * 0.7 * speed + flare.userData.phase);
      flare.material.opacity = 0.12 + pulse * 0.14;
      flare.scale.setScalar(20 + flare.userData.phase * 2 + pulse * 5);
    }
  }

  for (const item of planetGroups) {
    item.group.rotation.y += delta * (item.config.id === 'jupiter' || item.config.id === 'saturn' ? 0.035 : 0.055) * speed;
    if (item.clouds) item.clouds.rotation.y += delta * 0.018 * speed;
    if (item.config.rings) {
      const ring = item.group.getObjectByName('saturn-rings');
      if (ring) ring.rotation.z += delta * 0.006 * speed;
    }
  }
  if (asteroidBelt) asteroidBelt.rotation.y += delta * 0.006 * speed;

  for (const points of stars) {
    points.rotation.y += delta * 0.0008 * speed;
    if (points.material) {
      const twinkle = reduced ? 1 : 0.88 + Math.sin(time * 0.5 + points.userData.phase) * 0.12;
      points.material.opacity = (points.userData.baseOpacity || 0.6)
        * lerp(1, 0.5, themeBlend)
        * twinkle;
    }
  }

  const scroll = getScrollState();
  targetU = clamp(scroll.u, 0, 1);
  const damp = reduced ? 2.4 : 5.4;
  currentU += (targetU - currentU) * (1 - Math.exp(-damp * Math.min(0.1, delta)));
  cameraCurve.getPoint(clamp(currentU, 0, 1), tmpPosition);
  targetCurve.getPoint(clamp(currentU, 0, 1), tmpTarget);

  if (reduced) parallax.set(0, 0);
  else parallax.lerp(parallaxTarget, 0.06);
  tmpDirection.copy(tmpTarget).sub(tmpPosition).normalize();
  tmpRight.crossVectors(tmpDirection, UP).normalize();
  tmpUp.crossVectors(tmpRight, tmpDirection).normalize();
  const viewDistance = tmpPosition.distanceTo(tmpTarget);
  const isNarrow = window.innerWidth <= 700;
  if (camera.fov !== (isNarrow ? 54 : 42)) {
    camera.fov = isNarrow ? 54 : 42;
    camera.updateProjectionMatrix();
  }
  const composition = window.innerWidth > 980 ? -viewDistance * 0.3 : window.innerWidth <= 700 ? -viewDistance * 0.08 : 0;
  const vertical = window.innerWidth <= 700 ? viewDistance * 0.24 : 0;
  tmpPosition.addScaledVector(tmpRight, composition + parallax.x * 1.6)
    .addScaledVector(tmpUp, vertical + parallax.y * 1.2);
  tmpTarget.addScaledVector(tmpRight, composition).addScaledVector(tmpUp, vertical);
  tmpPosition.y += Math.sin(time * 0.25) * 0.3 * speed;

  camera.position.lerp(tmpPosition, 1 - Math.exp(-8 * Math.min(0.1, delta)));
  camera.lookAt(tmpTarget);
  camera.rotateZ(Math.sin(time * 0.12) * 0.006 + (reduced ? 0 : parallax.x * 0.012));

  // Culling manual: planetas muito distantes da câmera não entram no draw.
  for (const item of planetGroups) {
    const visible = camera.position.distanceTo(item.group.position) < 520;
    item.group.visible = visible;
    if (item.orbit) item.orbit.visible = visible;
  }

  if (warpUntil && performance.now() > warpUntil) {
    warpUntil = 0;
    warpTarget = 0;
  }
  warp += (warpTarget - warp) * (1 - Math.exp(-6 * delta));
  if (warp < 0.002 && warpTarget === 0) warp = 0;
  if (warpGroup) {
    const active = quality.warp && !reduced && warp > 0.01;
    warpGroup.visible = active;
    if (active) {
      warpMaterial.opacity = Math.min(0.8, warp * 0.7);
      warpGroup.scale.z = 1 + warp * 1.6;
      warpGroup.rotation.z += delta * 0.4;
    }
  }
  metrics.warp = warp;

  if (flybyGroup) {
    flybyGroup.visible = quality.flyby && !reduced;
    if (flybyGroup.visible && flyby) {
      for (const mesh of flyby) {
        const config = mesh.userData;
        mesh.position.x = config.x + Math.sin(time * 0.08 + config.phase) * 3;
        mesh.position.y = config.y + Math.sin(time * 0.12 + config.phase) * 5;
        mesh.rotation.y += delta * 0.3;
      }
    }
  }

  const activeIndex = clamp(Math.round(scroll.sectionIndex), 0, planetGroups.length - 1);
  if (planetGroups[activeIndex] && currentPlanet !== planetGroups[activeIndex]) {
    if (currentPlanet) {
      currentPlanet.mesh.scale.setScalar(currentPlanet.config.radius);
      if (currentPlanet.mesh.material?.emissive) {
        currentPlanet.mesh.material.emissiveIntensity = currentPlanet.config.night ? 0.5 : 0;
      }
    }
    currentPlanet = planetGroups[activeIndex];
    hovered = false;
    updateHoverLabel();
  }
  updateHover();
  renderer.render(scene, camera);
  metrics.webgl = `on · ${renderer.info.render.calls} calls · ${qualityLevel}`;
  maybeAdaptQuality(delta);
}

function onResize() {
  if (!renderer || !camera) return;
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setPixelRatio(quality.pixelRatio);
  renderer.setSize(window.innerWidth, window.innerHeight, false);
  metrics.pixelRatio = quality.pixelRatio;
}

function scheduleResize() {
  window.clearTimeout(resizeTimer);
  resizeTimer = window.setTimeout(onResize, 120);
}

function onPointerMove(event) {
  if (reduced || event.pointerType === 'touch') return;
  const target = event.target;
  if (target?.closest?.('button, a, input, textarea, select, label, .panel, .modal, .sidebar, .topbar, .progress-rail, #miniTimer, #selectionTooltip')) {
    pointerActive = false;
    parallaxTarget.set(0, 0);
    return;
  }
  pointer.x = (event.clientX / window.innerWidth) * 2 - 1;
  pointer.y = -(event.clientY / window.innerHeight) * 2 + 1;
  parallaxTarget.set(pointer.x, pointer.y);
  pointerActive = true;
}

function onPointerLeave() {
  pointerActive = false;
  parallaxTarget.set(0, 0);
}

function dispose() {
  if (disposed) return;
  disposed = true;
  if (taskOff) { taskOff(); taskOff = null; }
  window.clearTimeout(resizeTimer);
  resizeObserver?.disconnect();
  resizeObserver = null;
  window.removeEventListener('resize', resizeHandler);
  window.removeEventListener('orientationchange', resizeHandler);
  window.removeEventListener('pointermove', pointerHandler);
  window.removeEventListener('orbit:warp', warpHandler);
  window.removeEventListener('orbit:theme', themeHandler);
  window.removeEventListener('orbit:lang', langHandler);
  window.removeEventListener('orbit:lite', liteHandler);
  document.removeEventListener('pointerleave', onPointerLeave);
  motionMedia?.removeEventListener?.('change', motionHandler);
  canvas?.removeEventListener('webglcontextlost', contextLostHandler);
  document.body.classList.remove('planet-hover');
  document.documentElement.classList.remove('scene-ready');
  hoverLabel?.remove();
  hoverLabel = null;

  if (flybyGroup && camera) camera.remove(flybyGroup);
  if (warpGroup && camera) camera.remove(warpGroup);
  flybyGroup = null;
  flyby = null;
  warpGroup = null;
  warpMaterial = null;

  for (const item of planetGroups) {
    scene?.remove(item.group);
    if (item.orbit) scene?.remove(item.orbit);
  }
  if (sun?.group) scene?.remove(sun.group);
  if (asteroidBelt) scene?.remove(asteroidBelt);
  for (const points of stars) scene?.remove(points);
  for (const sprite of sprites) scene?.remove(sprite);
  if (scene) scene.clear();

  for (const geometry of geometries) geometry.dispose?.();
  for (const material of materials) {
    for (const value of Object.values(material)) {
      if (value && value.isTexture) value.dispose();
    }
    material.dispose?.();
  }
  for (const texture of textures) texture.dispose?.();
  geometries = [];
  materials = [];
  textures = [];
  sprites = [];
  stars = [];
  planetGroups = [];
  planetMeshes = [];
  asteroidBelt = null;
  sun = null;
  sunLight = null;
  fillLight = null;
  camera = null;
  scene = null;
  cameraCurve = null;
  targetCurve = null;
  sphereGeometry = null;
  themeReady = false;
  warp = 0;
  warpTarget = 0;
  warpUntil = 0;
  qualityTimer = 0;
  qualityCooldown = 0;
  renderer?.dispose();
  renderer?.forceContextLoss?.();
  renderer = null;
  metrics.webgl = 'off';
  metrics.warp = 0;
  if (canvas) {
    canvas.classList.remove('ready');
    canvas.style.opacity = '0';
  }
}

let canvas = null;

function bindPointer() {
  if (!pointerHandler) return;
  window.removeEventListener('pointermove', pointerHandler);
  if (!reduced) window.addEventListener('pointermove', pointerHandler, { passive: true });
}

export function setReducedMotion(value) {
  reduced = Boolean(value);
  if (reduced) {
    pointerActive = false;
    parallax.set(0, 0);
    parallaxTarget.set(0, 0);
    warp = 0;
    warpTarget = 0;
    warpUntil = 0;
    if (warpGroup) warpGroup.visible = false;
  }
  if (flybyGroup) flybyGroup.visible = !reduced && quality.flyby;
  bindPointer();
}

export async function initScene({ reduced: startReduced = false } = {}) {
  if (initializing || renderer || isLite()) return;
  canvas = document.querySelector('#orbit-canvas');
  if (!canvas) return;
  initializing = true;
  disposed = false;
  reduced = Boolean(startReduced) || prefersReducedMotion();
  document.documentElement.classList.remove('webgl-off');
  try {
    renderer = new THREE.WebGLRenderer({
      canvas,
      alpha: true,
      antialias: !IS_MOBILE,
      powerPreference: 'high-performance',
    });
    renderer.setPixelRatio(quality.pixelRatio);
    renderer.setSize(window.innerWidth, window.innerHeight, false);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.02;
    renderer.setClearColor(0x000000, 0);
    await nextFrame();
    if (disposed) return;

    theme = document.documentElement.dataset.theme || 'dark';
    await buildScene();
    if (disposed) return;
    resizeHandler = scheduleResize;
    pointerHandler = onPointerMove;
    themeHandler = (event) => updateTheme(event.detail?.theme);
    langHandler = () => updateHoverLabel();
    liteHandler = () => {
      if (isLite()) dispose();
    };
    warpHandler = (event) => {
      if (reduced || !quality.warp) return;
      warpTarget = clamp(Number(event.detail?.intensity) || 1, 0, 1);
      warpUntil = performance.now() + (Number(event.detail?.duration) || 1600);
    };
    contextLostHandler = (event) => {
      event.preventDefault();
      metrics.webgl = 'lost';
      document.documentElement.classList.add('webgl-off');
      dispose();
    };
    motionMedia = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
    motionHandler = (event) => setReducedMotion(event.matches);
    window.addEventListener('resize', resizeHandler, { passive: true });
    window.addEventListener('orientationchange', resizeHandler, { passive: true });
    document.addEventListener('pointerleave', onPointerLeave);
    window.addEventListener('orbit:theme', themeHandler);
    window.addEventListener('orbit:lang', langHandler);
    window.addEventListener('orbit:lite', liteHandler);
    window.addEventListener('orbit:warp', warpHandler);
    motionMedia?.addEventListener?.('change', motionHandler);
    canvas.addEventListener('webglcontextlost', contextLostHandler, false);
    if ('ResizeObserver' in window) {
      resizeObserver = new ResizeObserver(scheduleResize);
      resizeObserver.observe(document.documentElement);
    }
    bindPointer();
    // Compila shaders em paralelo quando o navegador suporta; evita um
    // primeiro frame gigante no mobile.
    if (renderer.compileAsync) {
      try { await renderer.compileAsync(scene, camera); } catch { /* segue para o primeiro render */ }
    }
    if (disposed) return;
    taskOff = addTask(tick);
    document.documentElement.classList.add('scene-ready');
    canvas.classList.add('ready');
    canvas.style.opacity = '1';
    metrics.webgl = 'on';
    metrics.quality = qualityLevel;
    metrics.pixelRatio = quality.pixelRatio;
    onResize();
  } catch (error) {
    metrics.webgl = 'error';
    canvas.style.opacity = '0';
    document.documentElement.classList.add('webgl-off');
    if (location.search.includes('debug')) console.warn('[orbit] WebGL', error);
    dispose();
  } finally {
    initializing = false;
  }
}

export function refreshScene() {
  if (isLite()) {
    dispose();
    return;
  }
  if (!renderer) initScene({ reduced: prefersReducedMotion() });
  else setThemeFromDom();
}

export function destroyScene() {
  dispose();
}
