/* Cena 3D do sistema solar: Sol procedural, planetas por aba, asteroides,
   estrelas em camadas, câmera por curva e interação por hover. */

import * as THREE from '../vendor/three.module.js';
import { addTask, metrics } from './loop.js';
import { clamp, lerp, motionOff } from './util.js';
import { getScrollState } from './scroll.js';
import { t } from './i18n.js';

const TAU = Math.PI * 2;
const UP = new THREE.Vector3(0, 1, 0);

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
let pointerMoved = false;
let sun = null;
let sunLight = null;
let fillLight = null;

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

/* --------------------------------------------------------------------------
   Ruído procedural e texturas
   -------------------------------------------------------------------------- */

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

function buildPlanetTexture(type, width, height) {
  const canvas = textureCanvas(width, height);
  const context = canvas.getContext('2d', { willReadFrequently: true });
  const image = context.createImageData(width, height);
  const data = image.data;
  const scale = type === 'jupiter' || type === 'saturn' ? 2.4 : type === 'earth' ? 2.9 : 3.4;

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
      const n1 = fbm3(nx * scale + 1.7, ny * scale + 4.2, nz * scale + 2.3, 4);
      const n2 = fbm3(nx * scale * 2.4 - 2.1, ny * scale * 2.4 + 0.8, nz * scale * 2.4 + 5.4, 3);
      const n3 = fbm3(nx * scale * 5.1 + 3.3, ny * scale * 5.1 - 1.4, nz * scale * 5.1 + 2.7, 2);
      const rgb = planetPixel(type, u, v, lat, n1, n2, n3);
      const index = (y * width + x) * 4;
      data[index] = rgb[0];
      data[index + 1] = rgb[1];
      data[index + 2] = rgb[2];
      data[index + 3] = 255;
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

function buildCloudTexture(width, height) {
  const canvas = textureCanvas(width, height);
  const context = canvas.getContext('2d', { willReadFrequently: true });
  const image = context.createImageData(width, height);
  const data = image.data;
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
      const n = fbm3(nx * 4.6 + 8.3, ny * 4.6 - 3.1, nz * 4.6 + 5.7, 4);
      const index = (y * width + x) * 4;
      data[index] = 255;
      data[index + 1] = 255;
      data[index + 2] = 255;
      data[index + 3] = n > 0.55 ? Math.round(clamp((n - 0.55) * 480, 0, 235)) : 0;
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
  const geometry = new THREE.SphereGeometry(18, 96, 64);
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
  const core = new THREE.Mesh(geometry, material);
  core.name = 'sun-core';
  group.add(core);
  geometries.push(geometry);
  materials.push(material);

  const innerTexture = makeSpriteTexture('rgba(255,250,225,1)', 'rgba(255,154,44,0.9)');
  const outerTexture = makeSpriteTexture('rgba(255,186,86,0.65)', 'rgba(255,104,20,0.24)');
  const inner = new THREE.Sprite(new THREE.SpriteMaterial({
    map: innerTexture, color: 0xffffff, transparent: true, opacity: 0.95,
    blending: THREE.AdditiveBlending, depthWrite: false,
  }));
  inner.scale.setScalar(62);
  inner.name = 'sun-inner-glow';
  group.add(inner);
  sprites.push(inner);
  materials.push(inner.material);

  const outer = new THREE.Sprite(new THREE.SpriteMaterial({
    map: outerTexture, color: 0xffffff, transparent: true, opacity: 0.6,
    blending: THREE.AdditiveBlending, depthWrite: false,
  }));
  outer.scale.setScalar(154);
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

function buildPlanet(config, index) {
  const group = new THREE.Group();
  const angle = (config.angle / 180) * Math.PI;
  group.position.set(Math.cos(angle) * config.orbit, 0, Math.sin(angle) * config.orbit);
  group.rotation.z = index === 6 ? 0.24 : index === 5 ? 1.2 : 0.03;

  const textureWidth = config.id === 'earth' || config.id === 'jupiter' || config.id === 'saturn' ? 512 : 256;
  const textureHeight = textureWidth / 2;
  const mapCanvas = buildPlanetTexture(config.texture, textureWidth, textureHeight);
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

  const geometry = new THREE.SphereGeometry(config.radius, 64, 48);
  geometries.push(geometry);
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = `planet-${config.id}`;
  mesh.userData.planet = config;
  mesh.userData.baseScale = 1;
  group.add(mesh);

  if (config.night) {
    const nightCanvas = buildNightTexture(textureWidth, textureHeight, mapCanvas);
    const nightMap = makeTexture(nightCanvas);
    material.emissiveMap = nightMap;
    material.emissive = new THREE.Color(0xffc76e);
    material.emissiveIntensity = 0.5;
    material.needsUpdate = true;
  }

  if (config.clouds) {
    const cloudMap = makeTexture(buildCloudTexture(textureWidth, textureHeight));
    cloudMap.wrapS = THREE.RepeatWrapping;
    const cloudMaterial = new THREE.MeshStandardMaterial({
      map: cloudMap,
      transparent: true,
      opacity: 0.78,
      depthWrite: false,
      roughness: 1,
      metalness: 0,
    });
    const cloudGeometry = new THREE.SphereGeometry(config.radius * 1.012, 64, 48);
    const clouds = new THREE.Mesh(cloudGeometry, cloudMaterial);
    clouds.name = 'earth-clouds';
    group.add(clouds);
    group.userData.clouds = clouds;
    geometries.push(cloudGeometry);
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
    const atmosphereGeometry = new THREE.SphereGeometry(config.radius * 1.045, 48, 36);
    const atmosphere = new THREE.Mesh(atmosphereGeometry, atmosphereMaterial);
    group.add(atmosphere);
    geometries.push(atmosphereGeometry);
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
  scene.add(orbit);
  geometries.push(orbitGeometry);
  materials.push(orbitMaterial);

  scene.add(group);
  return { group, mesh, config, clouds: group.userData.clouds || null };
}

function buildAsteroids() {
  const count = 1100;
  const geometry = new THREE.IcosahedronGeometry(0.55, 0);
  const material = MATERIAL_ASTEROID;
  const mesh = new THREE.InstancedMesh(geometry, material, count);
  mesh.name = 'asteroid-belt';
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
  materials.push(material);
  return mesh;
}

function buildStars() {
  const layers = [
    { count: 1400, radius: 720, size: 1.4, opacity: 0.8, color: 0xffffff },
    { count: 900, radius: 1100, size: 2.1, opacity: 0.55, color: 0x9fb6ff },
    { count: 500, radius: 1500, size: 3.0, opacity: 0.35, color: 0xffd9a0 },
  ];
  for (const layer of layers) {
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

function buildScene() {
  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(42, window.innerWidth / window.innerHeight, 0.1, 4000);
  camera.position.set(150, 30, 20);
  scene.add(camera);

  fillLight = new THREE.PointLight(0xbfd4ff, 0.55, 0, 0);
  fillLight.position.set(0, 8, 12);
  camera.add(fillLight);

  const ambient = new THREE.AmbientLight(0x8899cc, 0.3);
  scene.add(ambient);

  sun = buildSun();
  planetGroups = PLANETS.map((config, index) => buildPlanet(config, index));
  planetMeshes = planetGroups.map((item) => item.mesh);
  asteroidBelt = buildAsteroids();
  buildStars();
  buildNebula();
  buildCameraPath();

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
      if (currentPlanet) currentPlanet.mesh.scale.setScalar(1);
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
  const scale = hovered ? 1.035 : 1;
  currentPlanet.mesh.scale.lerp(new THREE.Vector3(scale, scale, scale), 0.16);
  if (currentPlanet.mesh.material?.emissive) {
    const base = currentPlanet.config.night ? 0.5 : 0;
    currentPlanet.mesh.material.emissiveIntensity = lerp(currentPlanet.mesh.material.emissiveIntensity, hovered ? base + 0.22 : base, 0.14);
  }
}

function updateTheme(next) {
  theme = next === 'light' ? 'light' : 'dark';
  if (!renderer) return;
  renderer.toneMappingExposure = theme === 'light' ? 1.12 : 1.02;
  if (sunLight) sunLight.intensity = theme === 'light' ? 3.1 : 3.7;
  if (fillLight) fillLight.intensity = theme === 'light' ? 0.85 : 0.55;
  if (scene) {
    scene.fog = null;
  }
  for (const points of stars) {
    if (points.material) {
      points.material.opacity = (points.userData.baseOpacity || 0.6) * (theme === 'light' ? 0.5 : 1);
    }
  }
  if (sun?.inner) sun.inner.material.opacity = theme === 'light' ? 0.6 : 0.95;
  if (sun?.outer) sun.outer.material.opacity = theme === 'light' ? 0.3 : 0.6;
  if (hoverLabel) hoverLabel.classList.toggle('light', theme === 'light');
}

function setThemeFromDom() {
  updateTheme(document.documentElement.dataset.theme || 'dark');
}

function tick(time, delta) {
  if (!renderer || !scene || !camera) return;
  sunTime += delta;
  if (sun?.material) sun.material.uniforms.uTime.value = sunTime;
  if (sun?.group) {
    sun.group.rotation.y += delta * 0.008;
    if (sunLight) sunLight.intensity = (theme === 'light' ? 3.1 : 3.7) + Math.sin(time * 1.4) * 0.12 + Math.sin(time * 3.7) * 0.05;
    if (sun.inner) {
      sun.inner.scale.setScalar(86 + Math.sin(time * 0.9) * 1.6);
      sun.inner.material.rotation = time * 0.02;
    }
    if (sun.outer) {
      sun.outer.scale.setScalar(210 + Math.sin(time * 0.6 + 1.2) * 3);
      sun.outer.material.rotation = -time * 0.012;
    }
    for (const flare of sprites) {
      if (!flare.userData.phase) continue;
      const pulse = 0.5 + 0.5 * Math.sin(time * 0.7 + flare.userData.phase);
      flare.material.opacity = 0.12 + pulse * 0.14;
      flare.scale.setScalar(20 + flare.userData.phase * 2 + pulse * 5);
    }
  }

  for (const item of planetGroups) {
    item.group.rotation.y += delta * (item.config.id === 'jupiter' || item.config.id === 'saturn' ? 0.035 : 0.055);
    if (item.clouds) item.clouds.rotation.y += delta * 0.018;
    if (item.config.rings) {
      const ring = item.group.getObjectByName('saturn-rings');
      if (ring) ring.rotation.z += delta * 0.006;
    }
  }
  if (asteroidBelt) asteroidBelt.rotation.y += delta * 0.006;

  for (const points of stars) {
    points.rotation.y += delta * 0.0008;
    if (points.material) {
      points.material.opacity = (points.userData.baseOpacity || 0.6)
        * (theme === 'light' ? 0.5 : 1)
        * (0.88 + Math.sin(time * 0.5 + points.userData.phase) * 0.12);
    }
  }

  const scroll = getScrollState();
  targetU = clamp(scroll.u, 0, 1);
  currentU += (targetU - currentU) * (1 - Math.exp(-5.4 * Math.min(0.1, delta)));
  const position = cameraCurve.getPoint(clamp(currentU, 0, 1));
  const target = targetCurve.getPoint(clamp(currentU, 0, 1));

  parallax.lerp(parallaxTarget, 0.06);
  const direction = target.clone().sub(position).normalize();
  const right = new THREE.Vector3().crossVectors(direction, UP).normalize();
  const up = new THREE.Vector3().crossVectors(right, direction).normalize();
  const viewDistance = position.distanceTo(target);
  const isNarrow = window.innerWidth <= 700;
  if (camera.fov !== (isNarrow ? 54 : 42)) {
    camera.fov = isNarrow ? 54 : 42;
    camera.updateProjectionMatrix();
  }
  const composition = window.innerWidth > 980 ? -viewDistance * 0.3 : window.innerWidth <= 700 ? -viewDistance * 0.08 : 0;
  const vertical = window.innerWidth <= 700 ? viewDistance * 0.24 : 0;
  position.add(right.clone().multiplyScalar(composition + parallax.x * 1.6)).add(up.clone().multiplyScalar(vertical + parallax.y * 1.2));
  target.add(right.clone().multiplyScalar(composition)).add(up.clone().multiplyScalar(vertical));
  position.y += Math.sin(time * 0.25) * 0.3;

  camera.position.lerp(position, 1 - Math.exp(-8 * Math.min(0.1, delta)));
  camera.lookAt(target);
  camera.rotateZ(Math.sin(time * 0.12) * 0.006);

  const activeIndex = clamp(Math.round(scroll.sectionIndex), 0, planetGroups.length - 1);
  if (planetGroups[activeIndex] && currentPlanet !== planetGroups[activeIndex]) {
    if (currentPlanet) {
      currentPlanet.mesh.scale.setScalar(1);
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
  metrics.webgl = `on · ${renderer.info.render.calls} calls`;
}

function onResize() {
  if (!renderer || !camera) return;
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(window.innerWidth, window.innerHeight, false);
}

function onPointerMove(event) {
  if (event.pointerType === 'touch') return;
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
  pointerMoved = true;
}

function onPointerLeave() {
  pointerActive = false;
  parallaxTarget.set(0, 0);
}

function dispose() {
  if (disposed) return;
  disposed = true;
  if (taskOff) { taskOff(); taskOff = null; }
  window.removeEventListener('resize', resizeHandler);
  window.removeEventListener('pointermove', pointerHandler);
  document.removeEventListener('pointerleave', onPointerLeave);
  window.removeEventListener('orbit:theme', themeHandler);
  window.removeEventListener('orbit:lang', langHandler);
  window.removeEventListener('orbit:lite', liteHandler);
  motionMedia?.removeEventListener?.('change', motionHandler);
  document.body.classList.remove('planet-hover');
  document.documentElement.classList.remove('scene-ready');
  hoverLabel?.remove();
  hoverLabel = null;

  for (const item of planetGroups) {
    scene?.remove(item.group);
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
  renderer?.dispose();
  renderer?.forceContextLoss?.();
  renderer = null;
  metrics.webgl = 'off';
  if (canvas) {
    canvas.classList.remove('is-ready');
    canvas.style.opacity = '0';
  }
}

let canvas = null;

export function initScene() {
  if (initializing || renderer || motionOff()) return;
  canvas = document.querySelector('#orbit-canvas');
  if (!canvas) return;
  initializing = true;
  disposed = false;
  try {
    renderer = new THREE.WebGLRenderer({
      canvas,
      alpha: true,
      antialias: true,
      powerPreference: 'high-performance',
    });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(window.innerWidth, window.innerHeight, false);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.02;
    renderer.setClearColor(0x000000, 0);

    theme = document.documentElement.dataset.theme || 'dark';
    buildScene();
    resizeHandler = onResize;
    pointerHandler = onPointerMove;
    themeHandler = (event) => updateTheme(event.detail?.theme);
    langHandler = () => updateHoverLabel();
    liteHandler = () => {
      if (motionOff()) dispose();
    };
    motionMedia = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
    motionHandler = () => {
      if (motionOff()) dispose();
    };
    window.addEventListener('resize', resizeHandler, { passive: true });
    window.addEventListener('pointermove', pointerHandler, { passive: true });
    document.addEventListener('pointerleave', onPointerLeave);
    window.addEventListener('orbit:theme', themeHandler);
    window.addEventListener('orbit:lang', langHandler);
    window.addEventListener('orbit:lite', liteHandler);
    motionMedia?.addEventListener?.('change', motionHandler);
    taskOff = addTask(tick);
    document.documentElement.classList.add('scene-ready');
    canvas.classList.add('ready');
    canvas.style.opacity = '1';
    metrics.webgl = 'on';
    onResize();
  } catch (error) {
    metrics.webgl = 'error';
    canvas.style.opacity = '0';
    if (location.search.includes('debug')) console.warn('[orbit] WebGL', error);
    dispose();
  } finally {
    initializing = false;
  }
}

export function refreshScene() {
  if (motionOff()) {
    dispose();
    return;
  }
  if (!renderer) initScene();
  else setThemeFromDom();
}

export function destroyScene() {
  dispose();
}
