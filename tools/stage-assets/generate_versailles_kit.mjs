import * as fs from 'node:fs/promises';
import path from 'node:path';
import * as zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

// Resolve Three.js from local package first, falling back to the workspace character-3d toolchain.
async function loadThreeToolchain() {
  const here = path.dirname(fileURLToPath(import.meta.url));
  try {
    const THREE = await import('three');
    const { GLTFExporter } = await import('three/addons/exporters/GLTFExporter.js');
    const { mergeGeometries } = await import('three/addons/utils/BufferGeometryUtils.js');
    return { THREE, GLTFExporter, mergeGeometries };
  } catch {
    const threeDir = path.resolve(
      here,
      '../../.agents/skills/uprising-character-3d/scripts/node_modules/three'
    );
    const toUrl = (rel) => new URL(`file:///${path.join(threeDir, rel).replace(/\\/g, '/')}`).href;
    const THREE = await import(toUrl('build/three.module.js'));
    const { GLTFExporter } = await import(toUrl('examples/jsm/exporters/GLTFExporter.js'));
    const { mergeGeometries } = await import(toUrl('examples/jsm/utils/BufferGeometryUtils.js'));
    return { THREE, GLTFExporter, mergeGeometries };
  }
}

// ---------------------------------------------------------------------------
// Headless Node.js Polyfills for GLTFExporter (FileReader + PNG DataTexture)
// ---------------------------------------------------------------------------
if (typeof globalThis.FileReader === 'undefined') {
  globalThis.FileReader = class FileReader {
    readAsArrayBuffer(blob) {
      blob.arrayBuffer().then((buf) => {
        this.result = buf;
        this.onloadend?.();
      });
    }
    readAsDataURL(blob) {
      blob.arrayBuffer().then((buf) => {
        this.result = `data:${blob.type || 'application/octet-stream'};base64,${Buffer.from(buf).toString('base64')}`;
        this.onloadend?.();
      });
    }
  };
}

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const typeBuf = Buffer.from(type, 'ascii');
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

function encodeRGBAtoPNG(rgba, width, height, flipY = false) {
  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    const srcY = flipY ? height - 1 - y : y;
    const dstOffset = y * (stride + 1);
    raw[dstOffset] = 0;
    const srcOffset = srcY * stride;
    for (let i = 0; i < stride; i++) raw[dstOffset + 1 + i] = rgba[srcOffset + i];
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  const idat = zlib.deflateSync(raw);
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', idat),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

if (typeof globalThis.ImageData === 'undefined') {
  globalThis.ImageData = class ImageData {
    constructor(data, width, height) {
      this.data = data;
      this.width = width;
      this.height = height;
    }
  };
}

if (typeof globalThis.HTMLCanvasElement === 'undefined') {
  globalThis.HTMLCanvasElement = class HTMLCanvasElement {
    constructor() {
      this.width = 1;
      this.height = 1;
      this._imageData = null;
      this._flipY = false;
    }
    getContext() {
      const canvas = this;
      const ensureBuf = () => {
        const need = Math.max(1, canvas.width * canvas.height * 4);
        if (!canvas._imageData || canvas._imageData.data.length !== need) {
          canvas._imageData = new ImageData(new Uint8ClampedArray(need), canvas.width, canvas.height);
        }
        return canvas._imageData.data;
      };
      return {
        fillStyle: '#000000',
        translate() {},
        scale(_sx, sy) {
          if (sy < 0) canvas._flipY = !canvas._flipY;
        },
        fillRect() {
          const buf = ensureBuf();
          const hex = String(this.fillStyle || '#000000');
          let r = 0, g = 255, b = 255, a = 255;
          if (hex.startsWith('#') && hex.length === 7) {
            r = parseInt(hex.slice(1, 3), 16);
            g = parseInt(hex.slice(3, 5), 16);
            b = parseInt(hex.slice(5, 7), 16);
          }
          for (let i = 0; i < buf.length; i += 4) {
            buf[i] = r;
            buf[i + 1] = g;
            buf[i + 2] = b;
            buf[i + 3] = a;
          }
        },
        drawImage(img) {
          const src = img?.data || img?._imageData?.data;
          if (src) {
            const buf = ensureBuf();
            const n = Math.min(buf.length, src.length);
            for (let i = 0; i < n; i++) buf[i] = src[i];
            return;
          }
          throw new Error('Use DataTexture instead of HTMLImageElement in headless Node.');
        },
        getImageData(_x, _y, w, h) {
          const buf = ensureBuf();
          return new ImageData(new Uint8ClampedArray(buf), w, h);
        },
        putImageData(imgData) {
          canvas._imageData = imgData;
        },
      };
    }
    toBlob(cb, mimeType = 'image/png') {
      if (!this._imageData) {
        cb(new Blob([new Uint8Array(0)], { type: mimeType }));
        return;
      }
      const png = encodeRGBAtoPNG(
        this._imageData.data,
        this._imageData.width,
        this._imageData.height,
        this._flipY
      );
      cb(new Blob([png], { type: mimeType }));
    }
  };
}

if (typeof globalThis.document === 'undefined') {
  globalThis.document = {
    createElement(tag) {
      if (tag !== 'canvas') throw new Error(`Unsupported tag: ${tag}`);
      return new globalThis.HTMLCanvasElement();
    },
  };
}

const { THREE, GLTFExporter, mergeGeometries } = await loadThreeToolchain();

const here = path.dirname(fileURLToPath(import.meta.url));
const OUT_DIR = path.resolve(here, '../../src/levels/versailles/assets');

// ---------------------------------------------------------------------------
// Procedural 256x256 PBR Textures & 11 Solterre Cyber-Baroque Materials
// ---------------------------------------------------------------------------
function hash2(x, y) {
  const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
  return n - Math.floor(n);
}

function fbm(u, v) {
  let sum = 0;
  let amp = 0.5;
  let fx = u * 6;
  let fy = v * 6;
  for (let o = 0; o < 4; o++) {
    const ix = Math.floor(fx);
    const iy = Math.floor(fy);
    const tx = fx - ix;
    const ty = fy - iy;
    const ux = tx * tx * (3 - 2 * tx);
    const uy = ty * ty * (3 - 2 * ty);
    const a = hash2(ix, iy);
    const b = hash2(ix + 1, iy);
    const c = hash2(ix, iy + 1);
    const d = hash2(ix + 1, iy + 1);
    const lerpAB = a + (b - a) * ux;
    const lerpCD = c + (d - c) * ux;
    sum += (lerpAB + (lerpCD - lerpAB) * uy) * amp;
    fx *= 2.02;
    fy *= 2.02;
    amp *= 0.5;
  }
  return sum;
}

function makeTexture(size, fillFn, srgb = true, repeat = 2) {
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = (y * size + x) * 4;
      const [r, g, b, a = 255] = fillFn(x / size, y / size, x, y);
      data[i] = Math.max(0, Math.min(255, Math.round(r)));
      data[i + 1] = Math.max(0, Math.min(255, Math.round(g)));
      data[i + 2] = Math.max(0, Math.min(255, Math.round(b)));
      data[i + 3] = Math.max(0, Math.min(255, Math.round(a)));
    }
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeat, repeat);
  tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  return tex;
}

function buildVersaillesMaterials() {
  // 1. Cream Marble (veined limestone/Carrara)
  const creamMarbleTex = makeTexture(256, (u, v) => {
    const turb = fbm(u, v);
    const vein = Math.pow(Math.max(0, 1 - Math.abs(Math.sin((u * 3.5 + v * 2.2 + turb * 2.4) * Math.PI))), 4.5);
    const speck = (turb - 0.5) * 18;
    const r = 242 - vein * 42 + speck;
    const g = 236 - vein * 44 + speck;
    const b = 224 - vein * 40 + speck;
    return [r, g, b, 255];
  }, true, 2);

  const creamMarbleRoughTex = makeTexture(256, (u, v) => {
    const turb = fbm(u, v);
    const vein = Math.pow(Math.max(0, 1 - Math.abs(Math.sin((u * 3.5 + v * 2.2 + turb * 2.4) * Math.PI))), 4.5);
    const val = 112 + (turb - 0.5) * 34 + vein * 28;
    return [val, val, val, 255];
  }, false, 2);

  // 2. Rosso Royal Marble
  const rossoMarbleTex = makeTexture(256, (u, v) => {
    const turb = fbm(u * 1.3 + 0.2, v * 1.3 + 0.5);
    const streak = Math.pow(Math.max(0, 1 - Math.abs(Math.sin((u * 4.0 - v * 2.8 + turb * 2.6) * Math.PI))), 6.0);
    const r = 205 + streak * 45 + (turb - 0.5) * 26;
    const g = 188 + streak * 48 + (turb - 0.5) * 20;
    const b = 188 + streak * 44 + (turb - 0.5) * 20;
    return [r, g, b, 255];
  }, true, 2);

  // 3. Geometric Versailles Basketweave Oak Parquet
  const parquetTex = makeTexture(256, (u, v) => {
    const cellX = Math.floor(u * 4);
    const cellY = Math.floor(v * 4);
    const lu = (u * 4) % 1;
    const lv = (v * 4) % 1;
    const horiz = (cellX + cellY) % 2 === 0;
    const plankCoord = horiz ? lv : lu;
    const grain = Math.sin((horiz ? u : v) * 90 + fbm(u * 2, v * 2) * 8) * 10;
    const groove = (lu < 0.045 || lv < 0.045 || Math.abs(plankCoord - 0.33) < 0.025 || Math.abs(plankCoord - 0.66) < 0.025) ? -38 : 0;
    const toneShift = ((cellX * 7 + cellY * 13) % 5 - 2) * 6;
    const c = 218 + grain + groove + toneShift;
    return [c, c - 8, c - 18, 255];
  }, true, 2);

  const parquetRoughTex = makeTexture(256, (u, v) => {
    const lu = (u * 4) % 1;
    const lv = (v * 4) % 1;
    const groove = (lu < 0.045 || lv < 0.045) ? 215 : 138;
    const n = (fbm(u * 2, v * 2) - 0.5) * 28;
    const val = groove + n;
    return [val, val, val, 255];
  }, false, 2);

  // 4. Brushed Solterre Gilt Gold
  const goldTex = makeTexture(256, (u, v, x, y) => {
    const brush = Math.sin(u * Math.PI * 36) * 5 + (hash2(x * 0.8, y * 0.2) - 0.5) * 14;
    const bevelPatina = (u < 0.04 || v < 0.04) ? -20 : 0;
    const c = 242 + brush + bevelPatina;
    return [c, c - 6, c - 14, 255];
  }, true, 2);

  // 5. Woven Crimson Velvet
  const velvetTex = makeTexture(256, (u, v, x, y) => {
    const weave = Math.sin(x * 1.1) * Math.sin(y * 1.1) * 12;
    const nap = (fbm(u, v) - 0.5) * 24;
    const sheen = Math.pow(Math.sin(u * Math.PI), 2) * 16;
    const c = 216 + weave + nap + sheen;
    return [c, c - 10, c - 8, 255];
  }, true, 3);

  // 6. Mottled Garden Boxwood Foliage
  const boxwoodTex = makeTexture(256, (u, v, x, y) => {
    const leaf = hash2(Math.floor(x / 3), Math.floor(y / 3)) * 55;
    const blotch = (fbm(u * 2, v * 2) - 0.5) * 38;
    const r = 180 + leaf + blotch;
    const g = 212 + leaf + blotch;
    const b = 175 + leaf * 0.7 + blotch;
    return [r, g, b, 255];
  }, true, 4);

  // 7. Brushed Dark Steel
  const steelTex = makeTexture(256, (u, v, x, y) => {
    const streak = Math.sin(v * Math.PI * 44) * 5 + (hash2(x * 0.2, y * 1.3) - 0.5) * 14;
    const base = 228 + streak;
    return [base, base + 2, base + 5, 255];
  }, true, 2);

  // 8. Botanical Garden Soil / Rose Petal / Palm Leaf Textures
  const soilTex = makeTexture(256, (u, v, x, y) => {
    const grit = (hash2(x * 0.7, y * 0.7) - 0.5) * 45;
    const clod = (fbm(u * 3, v * 3) - 0.5) * 50;
    const c = 175 + grit + clod;
    return [c + 12, c, c - 10, 255];
  }, true, 3);

  const palmTex = makeTexture(256, (u, v, x, y) => {
    const vein = Math.sin(u * Math.PI * 22) * 10 + (hash2(x * 0.4, y * 0.4) - 0.5) * 18;
    const mottle = (fbm(u * 2.5, v * 2.5) - 0.5) * 32;
    return [182 + vein + mottle, 224 + vein + mottle, 180 + mottle, 255];
  }, true, 3);

  const roseTex = makeTexture(256, (u, v) => {
    const swirl = Math.sin((u + v) * Math.PI * 6) * 14 + (fbm(u * 3, v * 3) - 0.5) * 26;
    return [238 + swirl, 182 + swirl * 0.4, 198 + swirl * 0.5, 255];
  }, true, 2);

  return {
    creamMarble: new THREE.MeshStandardMaterial({
      name: 'VersaillesCreamMarble',
      color: 0xe6dcc8,
      map: creamMarbleTex,
      roughnessMap: creamMarbleRoughTex,
      metalness: 0.12,
      roughness: 0.44,
    }),
    rossoMarble: new THREE.MeshStandardMaterial({
      name: 'VersaillesRossoMarble',
      color: 0x6b262c,
      map: rossoMarbleTex,
      roughnessMap: creamMarbleRoughTex,
      metalness: 0.14,
      roughness: 0.36,
    }),
    parquetOak: new THREE.MeshStandardMaterial({
      name: 'VersaillesParquetOak',
      color: 0x634227,
      map: parquetTex,
      roughnessMap: parquetRoughTex,
      metalness: 0.06,
      roughness: 0.56,
    }),
    giltGold: new THREE.MeshStandardMaterial({
      name: 'SolterreGiltGold',
      color: 0xcfa349,
      map: goldTex,
      metalness: 0.86,
      roughness: 0.28,
    }),
    bronze: new THREE.MeshStandardMaterial({
      name: 'PatinaBronze',
      color: 0x3e3326,
      metalness: 0.82,
      roughness: 0.44,
    }),
    mirrorGlass: new THREE.MeshStandardMaterial({
      name: 'MirrorSilverGlass',
      color: 0xc2d6e8,
      metalness: 0.92,
      roughness: 0.08,
    }),
    windowGlass: new THREE.MeshStandardMaterial({
      name: 'PalaceWindowGlass',
      color: 0xcde4f5,
      metalness: 0.1,
      roughness: 0.08,
      transparent: true,
      opacity: 0.24,
      depthWrite: false,
    }),
    velvetCrimson: new THREE.MeshStandardMaterial({
      name: 'RoyalVelvetCrimson',
      color: 0x731924,
      map: velvetTex,
      metalness: 0.04,
      roughness: 0.88,
    }),
    aegisSteel: new THREE.MeshStandardMaterial({
      name: 'AegisSlateSteel',
      color: 0x1e232c,
      map: steelTex,
      metalness: 0.76,
      roughness: 0.44,
    }),
    helionAmber: new THREE.MeshStandardMaterial({
      name: 'HelionAmberGlow',
      color: 0xffdf96,
      emissive: 0xffb84a,
      emissiveIntensity: 2.2,
      metalness: 0.05,
      roughness: 0.22,
    }),
    cyanHolo: new THREE.MeshStandardMaterial({
      name: 'SolterreCyanHolo',
      color: 0x28d6f0,
      emissive: 0x18b8d6,
      emissiveIntensity: 1.8,
      metalness: 0.12,
      roughness: 0.25,
    }),
    boxwood: new THREE.MeshStandardMaterial({
      name: 'GardenBoxwood',
      color: 0x24452b,
      map: boxwoodTex,
      metalness: 0.02,
      roughness: 0.88,
    }),
    palmFoliage: new THREE.MeshStandardMaterial({
      name: 'PalmFoliage',
      color: 0x336336,
      map: palmTex,
      metalness: 0.02,
      roughness: 0.76,
    }),
    citrusOrange: new THREE.MeshStandardMaterial({
      name: 'CitrusOrangeFruit',
      color: 0xe86c1a,
      metalness: 0.04,
      roughness: 0.34,
    }),
    roseBlossom: new THREE.MeshStandardMaterial({
      name: 'VersaillesRoseBlossom',
      color: 0xc92a49,
      map: roseTex,
      metalness: 0.02,
      roughness: 0.72,
    }),
    gardenSoil: new THREE.MeshStandardMaterial({
      name: 'GardenSoilMulch',
      color: 0x2e2118,
      map: soilTex,
      metalness: 0.0,
      roughness: 0.96,
    }),
  };
}

// ---------------------------------------------------------------------------
// Geometry Normalization & Batching Helpers
// ---------------------------------------------------------------------------
function normalizeForMerge(rawGeo) {
  const geo = rawGeo.index ? rawGeo.toNonIndexed() : rawGeo.clone();
  for (const name of Object.keys(geo.attributes)) {
    if (name !== 'position' && name !== 'normal' && name !== 'uv') {
      geo.deleteAttribute(name);
    }
  }
  if (!geo.attributes.normal) geo.computeVertexNormals();
  if (!geo.attributes.uv) {
    const count = geo.attributes.position.count;
    const uv = new Float32Array(count * 2);
    const pos = geo.attributes.position;
    for (let i = 0; i < count; i++) {
      uv[i * 2] = pos.getX(i) * 0.5 + 0.5;
      uv[i * 2 + 1] = pos.getY(i) * 0.5 + 0.5;
    }
    geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  }
  return geo;
}

function flipWinding(nonIndexedGeo) {
  const geo = nonIndexedGeo.clone();
  const pos = geo.attributes.position;
  const norm = geo.attributes.normal;
  const uv = geo.attributes.uv;
  for (let i = 0; i < pos.count; i += 3) {
    const x1 = pos.getX(i + 1), y1 = pos.getY(i + 1), z1 = pos.getZ(i + 1);
    const x2 = pos.getX(i + 2), y2 = pos.getY(i + 2), z2 = pos.getZ(i + 2);
    pos.setXYZ(i + 1, x2, y2, z2);
    pos.setXYZ(i + 2, x1, y1, z1);
    if (norm) {
      const nx1 = norm.getX(i + 1), ny1 = norm.getY(i + 1), nz1 = norm.getZ(i + 1);
      const nx2 = norm.getX(i + 2), ny2 = norm.getY(i + 2), nz2 = norm.getZ(i + 2);
      norm.setXYZ(i + 1, -nx2, -ny2, -nz2);
      norm.setXYZ(i + 2, -nx1, -ny1, -nz1);
      norm.setXYZ(i, -norm.getX(i), -norm.getY(i), -norm.getZ(i));
    }
    if (uv) {
      const u1 = uv.getX(i + 1), v1 = uv.getY(i + 1);
      const u2 = uv.getX(i + 2), v2 = uv.getY(i + 2);
      uv.setXY(i + 1, u2, v2);
      uv.setXY(i + 2, u1, v1);
    }
  }
  return geo;
}

function createBatchCollector() {
  const buckets = new Map();
  const mat4 = new THREE.Matrix4();
  const quat = new THREE.Quaternion();
  const euler = new THREE.Euler();
  const posV = new THREE.Vector3();
  const scaleV = new THREE.Vector3(1, 1, 1);

  function add(geo, material, pos = [0, 0, 0], rot = [0, 0, 0], scale = [1, 1, 1]) {
    const norm = normalizeForMerge(geo);
    posV.set(pos[0], pos[1], pos[2]);
    euler.set(rot[0], rot[1], rot[2], 'XYZ');
    quat.setFromEuler(euler);
    scaleV.set(scale[0], scale[1], scale[2]);
    mat4.compose(posV, quat, scaleV);
    norm.applyMatrix4(mat4);
    if (!buckets.has(material)) buckets.set(material, []);
    buckets.get(material).push(norm);
    geo.dispose();
  }

  function addBox(size, material, pos = [0, 0, 0], rot = [0, 0, 0]) {
    add(new THREE.BoxGeometry(size[0], size[1], size[2]), material, pos, rot);
  }

  function addCyl(rTop, rBot, h, segs, material, pos = [0, 0, 0], rot = [0, 0, 0]) {
    add(new THREE.CylinderGeometry(rTop, rBot, h, segs, 1, false), material, pos, rot);
  }

  function addLathe(profilePts, segs, material, pos = [0, 0, 0], rot = [0, 0, 0]) {
    const pts = profilePts.map(([r, y]) => new THREE.Vector2(Math.max(0.002, r), y));
    add(new THREE.LatheGeometry(pts, segs), material, pos, rot);
  }

  function addTube(ptsArr, tubularSegs, radius, radialSegs, material, pos = [0, 0, 0], rot = [0, 0, 0]) {
    const curve = new THREE.CatmullRomCurve3(ptsArr.map((p) => new THREE.Vector3(...p)));
    add(new THREE.TubeGeometry(curve, tubularSegs, radius, radialSegs, false), material, pos, rot);
  }

  function addBoxBeam(aArr, bArr, w, d, material) {
    const a = new THREE.Vector3(...aArr);
    const b = new THREE.Vector3(...bArr);
    const dir = new THREE.Vector3().subVectors(b, a);
    const len = dir.length();
    if (len < 1e-5) return;
    const box = new THREE.BoxGeometry(w, len, d);
    const norm = normalizeForMerge(box);
    box.dispose();
    const mid = a.clone().add(b).multiplyScalar(0.5);
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
    mat4.compose(mid, q, new THREE.Vector3(1, 1, 1));
    norm.applyMatrix4(mat4);
    if (!buckets.has(material)) buckets.set(material, []);
    buckets.get(material).push(norm);
  }

  function addSunburst(center, radius, count, mat, beamWidth = 0.055, depth = 0.05) {
    const [cx, cy, cz] = center;
    add(new THREE.TorusGeometry(radius * 0.56, depth * 0.65, 8, 24), mat, center);
    add(new THREE.CylinderGeometry(radius * 0.22, radius * 0.22, depth, 14), mat, center, [Math.PI / 2, 0, 0]);
    for (let i = 0; i < count; i++) {
      const ang = (Math.PI * 2 * i) / count;
      const len = radius * (i % 2 === 0 ? 0.54 : 0.36);
      const rMid = radius * 0.60 + len * 0.48;
      addBox(
        [beamWidth, len, depth * 0.8],
        mat,
        [cx + Math.sin(ang) * rMid, cy + Math.cos(ang) * rMid, cz],
        [0, 0, -ang]
      );
    }
  }

  function buildInto(parent, prefix) {
    const sorted = [...buckets.entries()].sort((a, b) => Number(a[0].transparent) - Number(b[0].transparent));
    for (const [material, geos] of sorted) {
      const merged = mergeGeometries(geos, false);
      for (const g of geos) g.dispose();
      if (!merged) throw new Error(`Failed to merge geometry batch for ${material.name}`);
      const mesh = new THREE.Mesh(merged, material);
      mesh.name = `${prefix}_${material.name}`;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      parent.add(mesh);
    }
  }

  return { add, addBox, addCyl, addLathe, addTube, addBoxBeam, addSunburst, buildInto };
}

// ---------------------------------------------------------------------------
// 1. Mirror Arcade Wall (4.0m W x 5.2m H x 0.75m D)
// ---------------------------------------------------------------------------
function buildMirrorArcadeWall(mats) {
  const root = new THREE.Group();
  root.name = 'VersaillesMirrorArcadeWall';
  const b = createBatchCollector();

  // Structural rear backing wall (4.0m W x 5.2m H)
  b.addBox([4.0, 5.20, 0.34], mats.creamMarble, [0, 2.60, -0.20]);
  // Stepped marble dado wainscot base (y = 0..1.05)
  b.addBox([4.0, 0.22, 0.72], mats.creamMarble, [0, 0.11, 0.0]);
  b.addBox([3.96, 0.72, 0.58], mats.creamMarble, [0, 0.58, -0.02]);
  b.addBox([2.36, 0.44, 0.05], mats.rossoMarble, [0, 0.58, 0.27]);
  b.addBox([2.44, 0.045, 0.06], mats.giltGold, [0, 0.81, 0.27]);
  b.addBox([2.44, 0.045, 0.06], mats.giltGold, [0, 0.35, 0.27]);
  // Dado rail sill
  b.addBox([4.0, 0.11, 0.66], mats.creamMarble, [0, 1.00, 0.0]);
  b.addBox([3.992, 0.04, 0.69], mats.giltGold, [0, 1.075, 0.0]);

  // Twin flanking fluted Rouge Royal marble pilasters with gilt capitals
  for (const sx of [-1.62, 1.62]) {
    b.addBox([0.62, 0.18, 0.64], mats.creamMarble, [sx, 1.18, 0.02]);
    b.addBox([0.52, 2.94, 0.54], mats.rossoMarble, [sx, 2.74, 0.01]);
    for (const fx of [-0.15, 0.0, 0.15]) {
      b.addBox([0.04, 2.74, 0.04], mats.giltGold, [sx + fx, 2.74, 0.29]);
    }
    b.addBox([0.60, 0.22, 0.62], mats.giltGold, [sx, 4.30, 0.02]);
    b.addBox([0.66, 0.14, 0.66], mats.creamMarble, [sx, 4.46, 0.02]);
  }

  // Arched Multi-Pane Mirror Bay (w = 2.28m, y = 1.12..4.28)
  b.addBox([2.32, 3.04, 0.04], mats.mirrorGlass, [0, 2.64, -0.015]);
  // Outer gilt arched mirror frame (curved extruded spandrels + vertical jambs)
  b.addBox([0.09, 2.02, 0.09], mats.giltGold, [-1.14, 2.13, 0.02]);
  b.addBox([0.09, 2.02, 0.09], mats.giltGold, [1.14, 2.13, 0.02]);
  // Semicircular arch frame + spandrel masonry above arch
  const spandrelShape = new THREE.Shape();
  spandrelShape.moveTo(-1.35, 3.12);
  spandrelShape.lineTo(1.35, 3.12);
  spandrelShape.lineTo(1.35, 4.46);
  spandrelShape.lineTo(-1.35, 4.46);
  spandrelShape.closePath();
  const hole = new THREE.Path();
  hole.absarc(0, 3.12, 1.14, 0, Math.PI, false);
  hole.lineTo(1.14, 3.12);
  spandrelShape.holes.push(hole);
  b.add(
    new THREE.ExtrudeGeometry(spandrelShape, { depth: 0.24, bevelEnabled: false, curveSegments: 16 }),
    mats.creamMarble,
    [0, 0, -0.03]
  );
  // Curved gilt archivolts
  for (let i = 0; i < 12; i++) {
    const a0 = (Math.PI * i) / 12;
    const a1 = (Math.PI * (i + 1)) / 12;
    b.addBoxBeam(
      [Math.cos(a0) * 1.14, 3.12 + Math.sin(a0) * 1.14, 0.14],
      [Math.cos(a1) * 1.14, 3.12 + Math.sin(a1) * 1.14, 0.14],
      0.065,
      0.16,
      mats.giltGold
    );
  }
  // Slender gilt mirror mullions (3x3 grid + sunburst arch transoms)
  for (const mx of [-0.38, 0.38]) {
    b.addBox([0.04, 3.04, 0.055], mats.giltGold, [mx, 2.64, 0.015]);
  }
  for (const my of [1.88, 2.64, 3.12, 3.68]) {
    const hw = my > 3.12 ? Math.sqrt(Math.max(0.1, 1.12 * 1.12 - (my - 3.12) * (my - 3.12))) * 2 : 2.24;
    b.addBox([hw, 0.04, 0.055], mats.giltGold, [0, my, 0.015]);
  }
  // Crowned Sunburst Keystone at arch apex
  b.addSunburst([0, 4.30, 0.25], 0.26, 8, mats.giltGold, 0.036, 0.06);

  // Upper Entablature & 2037 Solterre Tactical Steel Cornice Conduit (y = 4.52..5.20)
  b.addBox([4.0, 0.236, 0.62], mats.creamMarble, [0, 4.638, 0.02]);
  b.addBox([3.992, 0.176, 0.56], mats.aegisSteel, [0, 4.85, 0.04]);
  b.addBox([3.92, 0.04, 0.05], mats.cyanHolo, [0, 4.85, 0.33]);
  b.addBox([4.0, 0.256, 0.74], mats.creamMarble, [0, 5.072, 0.02]);
  b.addBox([3.992, 0.05, 0.75], mats.giltGold, [0, 4.95, 0.02]);

  b.buildInto(root, 'MirrorArcadeWall');
  return root;
}

// ---------------------------------------------------------------------------
// 2. Fluted Column (1.1m x 5.2m x 1.1m)
// ---------------------------------------------------------------------------
function buildFlutedColumn(mats) {
  const root = new THREE.Group();
  root.name = 'VersaillesFlutedColumn';
  const b = createBatchCollector();

  // Stepped square marble plinth (y = 0..0.72) with Solterre cyan security collar
  b.addBox([1.10, 0.22, 1.10], mats.creamMarble, [0, 0.11, 0]);
  b.addBox([0.96, 0.06, 0.96], mats.aegisSteel, [0, 0.25, 0]);
  b.addBox([0.98, 0.032, 0.98], mats.cyanHolo, [0, 0.25, 0]);
  b.addBox([0.92, 0.34, 0.92], mats.rossoMarble, [0, 0.45, 0]);
  b.addBox([0.98, 0.10, 0.98], mats.creamMarble, [0, 0.67, 0]);

  // Bronze Attic base torus collars
  b.add(new THREE.TorusGeometry(0.41, 0.055, 8, 20), mats.bronze, [0, 0.76, 0], [Math.PI / 2, 0, 0]);
  b.add(new THREE.TorusGeometry(0.37, 0.04, 8, 20), mats.giltGold, [0, 0.84, 0], [Math.PI / 2, 0, 0]);

  // Entasis fluted marble shaft (y = 0.86..4.46) with gilt vertical flute ribs
  b.addCyl(0.32, 0.36, 3.60, 16, mats.creamMarble, [0, 2.66, 0]);
  for (let i = 0; i < 8; i++) {
    const ang = (Math.PI * 2 * i) / 8;
    const x = Math.sin(ang) * 0.345;
    const z = Math.cos(ang) * 0.345;
    b.addCyl(0.025, 0.028, 3.40, 6, mats.giltGold, [x, 2.66, z]);
  }
  // Astragal bronze collar ring beneath capital
  b.add(new THREE.TorusGeometry(0.34, 0.04, 8, 20), mats.bronze, [0, 4.48, 0], [Math.PI / 2, 0, 0]);

  // Tiered Corinthian-inspired Gilt & Marble Capital (y = 4.50..5.20)
  b.addCyl(0.44, 0.33, 0.34, 14, mats.giltGold, [0, 4.68, 0]);
  for (let i = 0; i < 4; i++) {
    const ang = (Math.PI * i) / 2 + Math.PI / 4;
    b.addBox([0.14, 0.16, 0.14], mats.giltGold, [Math.cos(ang) * 0.42, 4.86, Math.sin(ang) * 0.42], [0, -ang, 0]);
  }
  b.addBox([0.96, 0.16, 0.96], mats.creamMarble, [0, 4.96, 0]);
  b.addBox([1.06, 0.16, 1.06], mats.giltGold, [0, 5.12, 0]);

  b.buildInto(root, 'FlutedColumn');
  return root;
}

// ---------------------------------------------------------------------------
// 3. Versailles Oak Parquet Floor Tile (4.0m x 0.16m x 4.0m, top flush y = 0)
// ---------------------------------------------------------------------------
function buildParquetFloorTile(mats) {
  const root = new THREE.Group();
  root.name = 'VersaillesParquetFloorTile';
  const b = createBatchCollector();

  // Structural sub-slab (y = -0.16..-0.02)
  b.addBox([4.0, 0.14, 4.0], mats.creamMarble, [0, -0.09, 0]);
  // Central recessed geometric oak parquet field (y = -0.02..0.0)
  b.addBox([3.36, 0.024, 3.36], mats.parquetOak, [0, -0.012, 0]);
  // Cream marble & Rouge Royal perimeter frames + thin gilt inlay strips
  for (const s of [-1.84, 1.84]) {
    b.addBox([4.0, 0.024, 0.32], mats.creamMarble, [0, -0.012, s]);
    b.addBox([3.42, 0.026, 0.04], mats.giltGold, [0, -0.011, s * 0.91]);
  }
  for (const s of [-1.84, 1.84]) {
    b.addBox([0.32, 0.024, 3.36], mats.creamMarble, [s, -0.012, 0]);
    b.addBox([0.04, 0.026, 3.36], mats.giltGold, [s * 0.91, -0.011, 0]);
  }
  // 4 Rouge Royal corner medallions
  for (const cx of [-1.84, 1.84]) {
    for (const cz of [-1.84, 1.84]) {
      b.addBox([0.30, 0.028, 0.30], mats.rossoMarble, [cx, -0.012, cz]);
      b.addBox([0.16, 0.030, 0.16], mats.giltGold, [cx, -0.011, cz], [0, Math.PI / 4, 0]);
    }
  }

  b.buildInto(root, 'ParquetFloorTile');
  return root;
}

// ---------------------------------------------------------------------------
// 4. Gilded Balustrade Section (4.0m W x 1.18m H x 0.42m D)
// ---------------------------------------------------------------------------
function buildGildedBalustrade(mats) {
  const root = new THREE.Group();
  root.name = 'VersaillesGildedBalustrade';
  const b = createBatchCollector();

  // Stepped marble curb base (y = 0..0.22)
  b.addBox([4.0, 0.14, 0.42], mats.creamMarble, [0, 0.07, 0]);
  b.addBox([3.92, 0.08, 0.32], mats.rossoMarble, [0, 0.18, 0]);

  // 7 turned LatheGeometry marble balusters (y = 0.22..0.88)
  const balProfile = [
    [0.095, 0.0],
    [0.095, 0.06],
    [0.055, 0.12],
    [0.095, 0.26],
    [0.065, 0.42],
    [0.042, 0.56],
    [0.075, 0.62],
    [0.085, 0.66],
  ];
  for (let i = 0; i < 7; i++) {
    const bx = -1.32 + i * 0.44;
    b.addLathe(balProfile, 12, mats.creamMarble, [bx, 0.22, 0]);
    b.add(new THREE.TorusGeometry(0.075, 0.016, 6, 12), mats.giltGold, [bx, 0.48, 0], [Math.PI / 2, 0, 0]);
  }

  // Gilded handrail cap & marble sub-rail (y = 0.88..1.00)
  b.addBox([3.56, 0.07, 0.28], mats.creamMarble, [0, 0.915, 0]);
  b.addBox([3.60, 0.055, 0.34], mats.giltGold, [0, 0.975, 0]);

  // End Newel Posts with gilt orb finials (x = +-1.82, y = 0..1.18)
  for (const nx of [-1.82, 1.82]) {
    b.addBox([0.36, 0.82, 0.36], mats.creamMarble, [nx, 0.59, 0]);
    b.addBox([0.24, 0.56, 0.38], mats.rossoMarble, [nx, 0.59, 0]);
    b.addBox([0.40, 0.08, 0.40], mats.giltGold, [nx, 1.00, 0]);
    b.addCyl(0.055, 0.085, 0.07, 10, mats.giltGold, [nx, 1.06, 0]);
    b.add(new THREE.SphereGeometry(0.085, 12, 10), mats.giltGold, [nx, 1.14, 0]);
  }

  b.buildInto(root, 'GildedBalustrade');
  return root;
}

// ---------------------------------------------------------------------------
// 5. Crystal Chandelier (2.2m dia x 2.5m H, bottom finial at y = 0.0, mount y = 2.50)
// ---------------------------------------------------------------------------
function buildCrystalChandelier(mats) {
  const root = new THREE.Group();
  root.name = 'VersaillesCrystalChandelier';
  const b = createBatchCollector();

  // Solterre bottom optical sensor finial (y = 0.00..0.38)
  b.addCyl(0.09, 0.025, 0.14, 10, mats.aegisSteel, [0, 0.07, 0]);
  b.add(new THREE.TorusGeometry(0.095, 0.018, 6, 14), mats.cyanHolo, [0, 0.16, 0], [Math.PI / 2, 0, 0]);
  b.addCyl(0.14, 0.09, 0.18, 12, mats.giltGold, [0, 0.27, 0]);

  // Turned central gilt spindle & hanging chain mount up to y = 2.50
  const spindleProfile = [
    [0.06, 0.36],
    [0.16, 0.52],
    [0.10, 0.72],
    [0.18, 0.94],
    [0.08, 1.18],
    [0.14, 1.46],
    [0.06, 1.72],
    [0.04, 2.02],
  ];
  b.addLathe(spindleProfile, 14, mats.giltGold, [0, 0, 0]);
  b.addCyl(0.025, 0.025, 0.44, 8, mats.bronze, [0, 2.24, 0]);
  b.addCyl(0.22, 0.10, 0.10, 14, mats.giltGold, [0, 2.45, 0]);

  // Decorative gilt hoops connecting scroll tiers
  b.add(new THREE.TorusGeometry(0.92, 0.026, 8, 28), mats.giltGold, [0, 0.88, 0], [Math.PI / 2, 0, 0]);
  b.add(new THREE.TorusGeometry(0.62, 0.022, 8, 24), mats.giltGold, [0, 1.42, 0], [Math.PI / 2, 0, 0]);

  // Lower tier: 8 scrolled TubeGeometry candle arms
  function addScrollTier(count, hubY, tipY, radius, angleOffset) {
    for (let i = 0; i < count; i++) {
      const ang = (Math.PI * 2 * i) / count + angleOffset;
      const ca = Math.cos(ang);
      const sa = Math.sin(ang);
      const pts = [
        [ca * 0.12, hubY, sa * 0.12],
        [ca * (radius * 0.55), hubY - 0.16, sa * (radius * 0.55)],
        [ca * (radius * 0.96), tipY - 0.14, sa * (radius * 0.96)],
        [ca * radius, tipY, sa * radius],
      ];
      b.addTube(pts, 10, 0.022, 6, mats.giltGold);
      const tx = ca * radius;
      const tz = sa * radius;
      // Bobeche saucer + candle + Helion amber flame
      b.addCyl(0.085, 0.035, 0.04, 10, mats.giltGold, [tx, tipY + 0.02, tz]);
      b.addCyl(0.026, 0.028, 0.15, 8, mats.creamMarble, [tx, tipY + 0.11, tz]);
      b.add(new THREE.OctahedronGeometry(0.042, 0), mats.helionAmber, [tx, tipY + 0.22, tz], [0, ang, 0], [0.75, 1.45, 0.75]);
      // Hanging crystal prism drops under each saucer
      b.add(new THREE.OctahedronGeometry(0.055, 0), mats.mirrorGlass, [tx, tipY - 0.09, tz], [0, ang, 0], [0.65, 1.5, 0.65]);
    }
  }

  addScrollTier(8, 0.72, 0.96, 1.06, 0);
  addScrollTier(4, 1.28, 1.50, 0.68, Math.PI / 4);

  // Crown crystal swag drops around upper hoop
  for (let i = 0; i < 8; i++) {
    const ang = (Math.PI * 2 * i) / 8 + Math.PI / 8;
    b.add(
      new THREE.OctahedronGeometry(0.06, 0),
      mats.mirrorGlass,
      [Math.cos(ang) * 0.62, 1.32, Math.sin(ang) * 0.62],
      [0, ang, 0],
      [0.6, 1.6, 0.6]
    );
  }

  b.buildInto(root, 'CrystalChandelier');
  return root;
}

// ---------------------------------------------------------------------------
// 6. Sun-King Throne Dais (4.6m W x 3.8m H x 3.2m D)
// ---------------------------------------------------------------------------
function buildSunKingThroneDais(mats) {
  const root = new THREE.Group();
  root.name = 'VersaillesSunKingThroneDais';
  const b = createBatchCollector();

  // 3-step Cream & Rouge Royal Marble Dais (y = 0..0.54)
  b.addBox([4.60, 0.18, 3.20], mats.creamMarble, [0, 0.09, 0]);
  b.addBox([4.15, 0.18, 2.75], mats.rossoMarble, [0, 0.27, -0.16]);
  b.addBox([3.70, 0.18, 2.30], mats.creamMarble, [0, 0.45, -0.32]);
  // Gold step trim strips
  b.addBox([4.62, 0.025, 0.04], mats.giltGold, [0, 0.17, 1.60]);
  b.addBox([4.17, 0.025, 0.04], mats.giltGold, [0, 0.35, 1.22]);
  b.addBox([3.72, 0.025, 0.04], mats.giltGold, [0, 0.53, 0.83]);

  // Crimson velvet carpet runner + brass stair rods
  b.addBox([1.36, 0.022, 1.05], mats.velvetCrimson, [0, 0.19, 1.08]);
  b.addBox([1.36, 0.022, 0.45], mats.velvetCrimson, [0, 0.37, 1.00]);
  b.addBox([1.36, 0.022, 1.58], mats.velvetCrimson, [0, 0.55, -0.10]);
  for (const [ry, rz] of [[0.19, 1.22], [0.37, 0.84], [0.55, 0.68]]) {
    b.addCyl(0.016, 0.016, 1.44, 8, mats.giltGold, [0, ry + 0.01, rz], [0, 0, Math.PI / 2]);
  }

  // Gilded Sun-King Throne (seated on dais top y = 0.54 at z = -0.58)
  const ty = 0.54;
  const tz = -0.58;
  b.addBox([1.06, 0.32, 0.86], mats.giltGold, [0, ty + 0.22, tz]);
  b.addBox([0.92, 0.12, 0.76], mats.velvetCrimson, [0, ty + 0.42, tz + 0.02]);
  // Front carved legs + scrolled armrests
  for (const sx of [-0.46, 0.46]) {
    b.addCyl(0.055, 0.04, 0.38, 10, mats.giltGold, [sx, ty + 0.19, tz + 0.36]);
    b.addBox([0.11, 0.08, 0.78], mats.giltGold, [sx, ty + 0.76, tz + 0.02]);
    b.addCyl(0.045, 0.045, 0.34, 8, mats.giltGold, [sx, ty + 0.57, tz + 0.32]);
  }
  // Tall tufted velvet backrest & gilt frame
  b.addBox([0.98, 1.56, 0.16], mats.giltGold, [0, ty + 1.24, tz - 0.36]);
  b.addBox([0.80, 1.38, 0.08], mats.velvetCrimson, [0, ty + 1.24, tz - 0.29]);
  // Crowned Sunburst Halo behind throne
  b.addSunburst([0, ty + 2.38, tz - 0.36], 0.68, 12, mats.giltGold, 0.065, 0.07);
  b.addCyl(0.18, 0.18, 0.08, 14, mats.helionAmber, [0, ty + 2.38, tz - 0.34], [Math.PI / 2, 0, 0]);

  // Twin Flanking Armored 2037 Solterre Power Conduits & Helion Pylons (x = +-1.48)
  for (const sx of [-1.48, 1.48]) {
    b.addBox([0.52, 0.14, 0.52], mats.aegisSteel, [sx, ty + 0.07, -0.78]);
    b.addCyl(0.18, 0.21, 1.95, 10, mats.aegisSteel, [sx, ty + 1.05, -0.78]);
    b.addCyl(0.11, 0.11, 1.60, 12, mats.helionAmber, [sx, ty + 1.05, -0.78]);
    // 4 protective cage ribs around glowing core
    for (let r = 0; r < 4; r++) {
      const ang = (Math.PI * r) / 2 + Math.PI / 4;
      b.addBox([0.045, 1.66, 0.045], mats.giltGold, [sx + Math.cos(ang) * 0.16, ty + 1.05, -0.78 + Math.sin(ang) * 0.16]);
    }
    b.addCyl(0.24, 0.18, 0.22, 10, mats.giltGold, [sx, ty + 2.12, -0.78]);
    b.add(new THREE.TorusGeometry(0.19, 0.02, 6, 14), mats.cyanHolo, [sx, ty + 1.92, -0.78], [Math.PI / 2, 0, 0]);
  }

  b.buildInto(root, 'SunKingThroneDais');
  return root;
}

// ---------------------------------------------------------------------------
// 7. Grand Fountain Basin (4.4m dia x 2.3m H)
// ---------------------------------------------------------------------------
function buildGrandFountainBasin(mats) {
  const root = new THREE.Group();
  root.name = 'VersaillesGrandFountainBasin';
  const b = createBatchCollector();

  // Octagonal stepped marble basin walls (outer dia 4.4m, height 0.52m)
  const rimProfile = [
    [2.20, 0.0],
    [2.20, 0.12],
    [2.05, 0.14],
    [2.05, 0.44],
    [2.16, 0.48],
    [2.16, 0.54],
    [1.86, 0.54],
    [1.86, 0.14],
    [0.01, 0.14],
  ];
  b.addLathe(rimProfile, 8, mats.creamMarble, [0, 0, 0], [0, Math.PI / 8, 0]);
  // Inner Rosso rim trim ring + glowing water surface
  b.add(new THREE.TorusGeometry(2.00, 0.04, 6, 8), mats.giltGold, [0, 0.54, 0], [Math.PI / 2, 0, Math.PI / 8]);
  b.addCyl(1.85, 1.85, 0.04, 16, mats.mirrorGlass, [0, 0.36, 0]);

  // 8 Bronze water spouts around basin curb
  for (let i = 0; i < 8; i++) {
    const ang = (Math.PI * 2 * i) / 8;
    const sx = Math.sin(ang) * 1.90;
    const sz = Math.cos(ang) * 1.90;
    b.addBox([0.16, 0.18, 0.22], mats.bronze, [sx, 0.48, sz], [0, ang, 0]);
    b.addCyl(0.025, 0.035, 0.16, 8, mats.giltGold, [Math.sin(ang) * 1.78, 0.46, Math.cos(ang) * 1.78], [Math.PI / 2 - 0.3, ang, 0]);
  }

  // Central sculpted 2-tier LatheGeometry marble pedestal & gilded sunburst obelisk crown (y = 0.14..2.30)
  const pedProfile = [
    [0.62, 0.14],
    [0.62, 0.38],
    [0.36, 0.55],
    [0.28, 0.88],
    [0.92, 1.02],
    [0.96, 1.12],
    [0.30, 1.16],
    [0.24, 1.52],
    [0.52, 1.62],
    [0.48, 1.70],
    [0.14, 1.74],
  ];
  b.addLathe(pedProfile, 16, mats.creamMarble, [0, 0, 0]);
  b.add(new THREE.TorusGeometry(0.95, 0.032, 6, 20), mats.giltGold, [0, 1.07, 0], [Math.PI / 2, 0, 0]);
  b.addCyl(0.16, 0.22, 0.42, 4, mats.giltGold, [0, 1.95, 0], [0, Math.PI / 4, 0]);
  b.add(new THREE.OctahedronGeometry(0.13, 0), mats.helionAmber, [0, 2.22, 0]);

  b.buildInto(root, 'GrandFountainBasin');
  return root;
}

// ---------------------------------------------------------------------------
// 8. Solar Shield Barricade (2.6m W x 1.25m H x 0.65m D)
// ---------------------------------------------------------------------------
function buildSolarShieldBarricade(mats) {
  const root = new THREE.Group();
  root.name = 'VersaillesSolarShieldBarricade';
  const b = createBatchCollector();

  // Heavy ballistic steel foot & angled armor glacier plates (y = 0..0.95)
  b.addBox([2.60, 0.14, 0.64], mats.aegisSteel, [0, 0.07, 0]);
  b.addBox([2.36, 0.72, 0.28], mats.aegisSteel, [0, 0.50, -0.04], [-0.14, 0, 0]);
  // Central House Bormes cream marble & gilt filigree armor fascia
  b.addBox([1.48, 0.64, 0.08], mats.creamMarble, [0, 0.52, 0.14], [-0.14, 0, 0]);
  b.addBox([1.54, 0.055, 0.10], mats.giltGold, [0, 0.83, 0.10], [-0.14, 0, 0]);
  b.addBox([1.54, 0.055, 0.10], mats.giltGold, [0, 0.21, 0.19], [-0.14, 0, 0]);
  b.addSunburst([0, 0.52, 0.19], 0.22, 8, mats.giltGold, 0.032, 0.04);

  // Flanking sloped blast shields
  for (const sx of [-1.02, 1.02]) {
    b.addBox([0.48, 0.76, 0.36], mats.rossoMarble, [sx, 0.50, 0.02], [-0.12, sx * -0.18, 0]);
    b.addBox([0.52, 0.08, 0.40], mats.giltGold, [sx, 0.88, -0.02], [-0.12, sx * -0.18, 0]);
  }

  // Top tactical shield emitters & Solterre cyan holo strip (y = 0.92..1.25)
  b.addBox([2.42, 0.10, 0.26], mats.aegisSteel, [0, 0.94, -0.08]);
  for (const ex of [-0.95, 0.0, 0.95]) {
    b.addBox([0.24, 0.18, 0.22], mats.aegisSteel, [ex, 1.08, -0.08]);
    b.addBox([0.16, 0.07, 0.24], mats.cyanHolo, [ex, 1.12, -0.08]);
  }
  b.addBox([2.10, 0.14, 0.03], mats.cyanHolo, [0, 1.16, -0.08]);

  b.buildInto(root, 'SolarShieldBarricade');
  return root;
}

// ---------------------------------------------------------------------------
// 9. Helion Candelabra Pylon (0.85m x 2.75m x 0.85m)
// ---------------------------------------------------------------------------
function buildHelionCandelabraPylon(mats) {
  const root = new THREE.Group();
  root.name = 'VersaillesHelionCandelabraPylon';
  const b = createBatchCollector();

  // Stepped Rouge Royal & Cream plinth (y = 0..0.78)
  b.addBox([0.85, 0.18, 0.85], mats.creamMarble, [0, 0.09, 0]);
  b.addBox([0.68, 0.46, 0.68], mats.rossoMarble, [0, 0.41, 0]);
  b.addBox([0.74, 0.12, 0.74], mats.giltGold, [0, 0.70, 0]);

  // Pressurized Helion Amber Core cylinder inside fluted bronze cage ribs (y = 0.76..2.06)
  b.addCyl(0.11, 0.11, 1.24, 12, mats.helionAmber, [0, 1.38, 0]);
  for (let i = 0; i < 6; i++) {
    const ang = (Math.PI * 2 * i) / 6;
    b.addCyl(0.022, 0.026, 1.30, 8, mats.bronze, [Math.cos(ang) * 0.18, 1.38, Math.sin(ang) * 0.18]);
  }
  b.add(new THREE.TorusGeometry(0.19, 0.025, 6, 16), mats.giltGold, [0, 1.38, 0], [Math.PI / 2, 0, 0]);
  b.addCyl(0.22, 0.16, 0.16, 12, mats.giltGold, [0, 2.04, 0]);

  // Crown + 4 curved lantern scroll arms (y = 2.04..2.75)
  b.addCyl(0.08, 0.08, 0.36, 10, mats.giltGold, [0, 2.28, 0]);
  b.add(new THREE.OctahedronGeometry(0.11, 0), mats.helionAmber, [0, 2.58, 0], [0, 0, 0], [0.8, 1.5, 0.8]);
  for (let i = 0; i < 4; i++) {
    const ang = (Math.PI * i) / 2 + Math.PI / 4;
    const ca = Math.cos(ang);
    const sa = Math.sin(ang);
    b.addTube(
      [
        [ca * 0.12, 2.06, sa * 0.12],
        [ca * 0.32, 2.04, sa * 0.32],
        [ca * 0.34, 2.34, sa * 0.34],
      ],
      8,
      0.022,
      6,
      mats.giltGold
    );
    b.addCyl(0.075, 0.035, 0.04, 10, mats.giltGold, [ca * 0.34, 2.35, sa * 0.34]);
    b.add(new THREE.OctahedronGeometry(0.055, 0), mats.helionAmber, [ca * 0.34, 2.45, sa * 0.34], [0, ang, 0], [0.75, 1.4, 0.75]);
  }

  b.buildInto(root, 'HelionCandelabraPylon');
  return root;
}

// ---------------------------------------------------------------------------
// 10. Royal Medici Urn on Plinth (0.95m x 2.05m x 0.95m)
// ---------------------------------------------------------------------------
function buildRoyalUrnPlinth(mats) {
  const root = new THREE.Group();
  root.name = 'VersaillesRoyalUrnPlinth';
  const b = createBatchCollector();

  // Paneled Cream Marble Pedestal with Brass Medallions (y = 0..1.12)
  b.addBox([0.95, 0.18, 0.95], mats.creamMarble, [0, 0.09, 0]);
  b.addBox([0.74, 0.74, 0.74], mats.creamMarble, [0, 0.55, 0]);
  b.addBox([0.86, 0.14, 0.86], mats.creamMarble, [0, 0.99, 0]);
  b.addBox([0.90, 0.05, 0.90], mats.giltGold, [0, 1.09, 0]);
  // 4 Side Rouge Royal inset panels + gilt sun medallions
  for (let i = 0; i < 4; i++) {
    const ang = (Math.PI * i) / 2;
    const dx = Math.sin(ang) * 0.38;
    const dz = Math.cos(ang) * 0.38;
    b.addBox([0.48, 0.52, 0.04], mats.rossoMarble, [dx, 0.55, dz], [0, ang, 0]);
    b.addCyl(0.11, 0.11, 0.04, 12, mats.giltGold, [Math.sin(ang) * 0.40, 0.55, Math.cos(ang) * 0.40], [Math.PI / 2, 0, -ang]);
  }

  // Sculpted LatheGeometry Medici Urn (y = 1.12..2.05)
  const urnProfile = [
    [0.24, 1.12],
    [0.24, 1.18],
    [0.10, 1.24],
    [0.14, 1.32],
    [0.34, 1.56],
    [0.28, 1.82],
    [0.36, 1.96],
    [0.38, 2.04],
    [0.28, 2.04],
    [0.24, 1.88],
  ];
  b.addLathe(urnProfile, 18, mats.creamMarble, [0, 0, 0]);
  b.add(new THREE.TorusGeometry(0.35, 0.032, 8, 20), mats.giltGold, [0, 1.98, 0], [Math.PI / 2, 0, 0]);
  b.add(new THREE.TorusGeometry(0.32, 0.024, 6, 20), mats.giltGold, [0, 1.54, 0], [Math.PI / 2, 0, 0]);
  // Dual curved gilt scroll handles
  for (const side of [-1, 1]) {
    b.addTube(
      [
        [side * 0.31, 1.48, 0],
        [side * 0.46, 1.62, 0],
        [side * 0.44, 1.86, 0],
        [side * 0.32, 1.90, 0],
      ],
      10,
      0.028,
      6,
      mats.giltGold
    );
  }

  b.buildInto(root, 'RoyalUrnPlinth');
  return root;
}

// ---------------------------------------------------------------------------
// 11. Orangerie Topiary Planter Box (1.5m W x 2.4m H x 1.5m D)
// ---------------------------------------------------------------------------
function buildTopiaryPlanter(mats) {
  const root = new THREE.Group();
  root.name = 'VersaillesTopiaryPlanter';
  const b = createBatchCollector();

  // Versailles Orangerie wood/limestone planter tub (y = 0..0.92)
  b.addBox([1.46, 0.14, 1.46], mats.creamMarble, [0, 0.07, 0]);
  b.addBox([1.28, 0.66, 1.28], mats.creamMarble, [0, 0.47, 0]);
  b.addBox([1.42, 0.10, 1.42], mats.giltGold, [0, 0.84, 0]);
  // 4 Corner steel/gilt posts & ball finials
  for (const cx of [-0.66, 0.66]) {
    for (const cz of [-0.66, 0.66]) {
      b.addBox([0.14, 0.86, 0.14], mats.bronze, [cx, 0.45, cz]);
      b.add(new THREE.SphereGeometry(0.085, 10, 8), mats.giltGold, [cx, 0.96, cz]);
    }
  }
  // Trunk & Sculpted 3-tier Baroque Boxwood Topiary (y = 0.86..2.40)
  b.addCyl(0.08, 0.11, 0.95, 8, mats.bronze, [0, 1.32, 0]);
  b.addCyl(0.56, 0.62, 0.36, 14, mats.boxwood, [0, 1.08, 0]);
  b.add(new THREE.SphereGeometry(0.52, 14, 10), mats.boxwood, [0, 1.56, 0]);
  b.add(new THREE.ConeGeometry(0.36, 0.66, 12), mats.boxwood, [0, 2.08, 0]);

  b.buildInto(root, 'TopiaryPlanter');
  return root;
}

// ---------------------------------------------------------------------------
// 12. Royal Velvet Banner Stand (1.1m W x 3.4m H x 0.75m D)
// ---------------------------------------------------------------------------
function buildVelvetBannerStand(mats) {
  const root = new THREE.Group();
  root.name = 'VersaillesVelvetBannerStand';
  const b = createBatchCollector();

  // Weighted stepped marble & bronze stand (y = 0..0.44)
  b.addCyl(0.36, 0.42, 0.14, 12, mats.creamMarble, [0, 0.07, 0]);
  b.addCyl(0.24, 0.30, 0.22, 12, mats.rossoMarble, [0, 0.24, 0]);
  b.add(new THREE.TorusGeometry(0.26, 0.032, 6, 14), mats.giltGold, [0, 0.35, 0], [Math.PI / 2, 0, 0]);

  // Gilded lance mast + sunburst finial (y = 0.34..3.40)
  b.addCyl(0.032, 0.038, 2.75, 10, mats.giltGold, [0, 1.72, -0.06]);
  b.addSunburst([0, 3.18, -0.06], 0.22, 8, mats.giltGold, 0.032, 0.045);

  // Horizontal brass crossbar + end tassels (y = 2.84)
  b.addCyl(0.024, 0.024, 1.08, 8, mats.giltGold, [0, 2.84, 0.06], [0, 0, Math.PI / 2]);
  for (const tx of [-0.55, 0.55]) {
    b.add(new THREE.SphereGeometry(0.045, 8, 8), mats.giltGold, [tx, 2.84, 0.06]);
  }

  // Gently rippled RoyalVelvetCrimson royal standard (front + offset flipped back, y = 1.05..2.84)
  const cloth = new THREE.PlaneGeometry(0.88, 1.74, 8, 14);
  const cPos = cloth.attributes.position;
  for (let i = 0; i < cPos.count; i++) {
    const x = cPos.getX(i);
    const y = cPos.getY(i);
    const tDown = 0.5 - y / 1.74;
    const ripple = Math.sin(tDown * Math.PI * 2.2 + x * 3.0) * 0.035 * tDown;
    // Swallowtail taper near bottom edge
    const scaleX = tDown > 0.78 ? 1 - (tDown - 0.78) * 1.1 : 1.0;
    cPos.setXYZ(i, x * scaleX, y, ripple);
  }
  cloth.computeVertexNormals();
  const frontNonIdx = normalizeForMerge(cloth);
  const backNonIdx = flipWinding(frontNonIdx);
  backNonIdx.translate(0, 0, -0.008);
  cloth.dispose();
  b.add(frontNonIdx, mats.velvetCrimson, [0, 1.96, 0.075]);
  b.add(backNonIdx, mats.velvetCrimson, [0, 1.96, 0.075]);

  // Gold border trim + geometric Solterre sunburst emblem on banner front
  b.addBox([0.90, 0.045, 0.035], mats.giltGold, [0, 2.82, 0.075]);
  b.addBox([0.04, 1.46, 0.03], mats.giltGold, [-0.42, 2.09, 0.082]);
  b.addBox([0.04, 1.46, 0.03], mats.giltGold, [0.42, 2.09, 0.082]);
  b.addSunburst([0, 2.15, 0.10], 0.24, 10, mats.giltGold, 0.032, 0.03);

  b.buildInto(root, 'VelvetBannerStand');
  return root;
}

// ---------------------------------------------------------------------------
// Shared Architectural Shell & Door/Window Glazing Helpers
// ---------------------------------------------------------------------------
function addVersaillesBayFrame(b, mats, {
  openingHalfW = 1.14,
  archSpringY = 3.12,
  dadoMode = 'full', // 'full' | 'stub' | 'none'
  includeUpperKeystone = true,
} = {}) {
  // Stepped marble dado wainscot base (either continuous under window or side stubs under pilasters)
  if (dadoMode === 'full') {
    b.addBox([4.0, 0.22, 0.72], mats.creamMarble, [0, 0.11, 0.0]);
    b.addBox([3.96, 0.72, 0.58], mats.creamMarble, [0, 0.58, -0.02]);
    b.addBox([2.36, 0.44, 0.05], mats.rossoMarble, [0, 0.58, 0.27]);
    b.addBox([2.44, 0.045, 0.06], mats.giltGold, [0, 0.81, 0.27]);
    b.addBox([2.44, 0.045, 0.06], mats.giltGold, [0, 0.35, 0.27]);
    b.addBox([4.0, 0.11, 0.66], mats.creamMarble, [0, 1.00, 0.0]);
    b.addBox([3.992, 0.04, 0.69], mats.giltGold, [0, 1.075, 0.0]);
  } else if (dadoMode === 'stub') {
    for (const sx of [-1.62, 1.62]) {
      b.addBox([0.76, 0.22, 0.72], mats.creamMarble, [sx, 0.11, 0.0]);
      b.addBox([0.72, 0.74, 0.58], mats.creamMarble, [sx, 0.59, -0.02]);
      b.addBox([0.74, 0.11, 0.66], mats.creamMarble, [sx, 1.00, 0.0]);
      b.addBox([0.74, 0.04, 0.69], mats.giltGold, [sx, 1.075, 0.0]);
    }
    // Thin wall cheek fills between opening edge and pilaster inner face
    const cheekW = Math.max(0.08, 1.36 - openingHalfW);
    const cheekX = openingHalfW + cheekW * 0.5;
    for (const side of [-1, 1]) {
      b.addBox([cheekW, 4.46, 0.46], mats.creamMarble, [side * cheekX, 2.23, -0.02]);
    }
  }

  // Twin flanking fluted Rouge Royal pilasters with gilt capitals
  for (const sx of [-1.62, 1.62]) {
    b.addBox([0.62, 0.18, 0.64], mats.creamMarble, [sx, 1.18, 0.02]);
    b.addBox([0.52, 2.94, 0.54], mats.rossoMarble, [sx, 2.74, 0.01]);
    for (const fx of [-0.15, 0.0, 0.15]) {
      b.addBox([0.04, 2.74, 0.04], mats.giltGold, [sx + fx, 2.74, 0.29]);
    }
    b.addBox([0.60, 0.22, 0.62], mats.giltGold, [sx, 4.30, 0.02]);
    b.addBox([0.66, 0.14, 0.66], mats.creamMarble, [sx, 4.46, 0.02]);
    // Outer wall fill blocks behind pilasters (x = +-1.68..+-2.00) so tile edges seal flush
    b.addBox([0.68, 4.48, 0.34], mats.creamMarble, [sx * 1.02, 2.24, -0.18]);
  }

  // Arch spandrel masonry above semicircular arch opening
  const spandrelShape = new THREE.Shape();
  spandrelShape.moveTo(-1.35, archSpringY);
  spandrelShape.lineTo(1.35, archSpringY);
  spandrelShape.lineTo(1.35, 4.48);
  spandrelShape.lineTo(-1.35, 4.48);
  spandrelShape.closePath();
  const hole = new THREE.Path();
  hole.absarc(0, archSpringY, openingHalfW, 0, Math.PI, false);
  hole.lineTo(openingHalfW, archSpringY);
  spandrelShape.holes.push(hole);
  b.add(
    new THREE.ExtrudeGeometry(spandrelShape, { depth: 0.34, bevelEnabled: false, curveSegments: 16 }),
    mats.creamMarble,
    [0, 0, -0.17]
  );

  // Curved gilt archivolts (front & rear reveals)
  for (let i = 0; i < 12; i++) {
    const a0 = (Math.PI * i) / 12;
    const a1 = (Math.PI * (i + 1)) / 12;
    for (const zArch of [-0.15, 0.15]) {
      b.addBoxBeam(
        [Math.cos(a0) * openingHalfW, archSpringY + Math.sin(a0) * openingHalfW, zArch],
        [Math.cos(a1) * openingHalfW, archSpringY + Math.sin(a1) * openingHalfW, zArch],
        0.06,
        0.10,
        mats.giltGold
      );
    }
  }

  if (includeUpperKeystone) {
    b.addSunburst([0, 4.30, 0.25], 0.25, 8, mats.giltGold, 0.036, 0.06);
  }

  // Upper Entablature & 2037 Solterre Tactical Steel Cornice Conduit (y = 4.52..5.20, 3.992m inset trims)
  b.addBox([4.0, 0.236, 0.62], mats.creamMarble, [0, 4.638, 0.02]);
  b.addBox([3.992, 0.176, 0.56], mats.aegisSteel, [0, 4.85, 0.04]);
  b.addBox([3.92, 0.04, 0.05], mats.cyanHolo, [0, 4.85, 0.33]);
  b.addBox([4.0, 0.256, 0.74], mats.creamMarble, [0, 5.072, 0.02]);
  b.addBox([3.992, 0.05, 0.75], mats.giltGold, [0, 4.95, 0.02]);
}

function addGlazedArchFanlight(b, mats, radius, springY, zPos = 0.0) {
  // Translucent semicircular glass fanlight disk
  const fanShape = new THREE.Shape();
  fanShape.moveTo(-radius, 0);
  fanShape.absarc(0, 0, radius, Math.PI, 0, true);
  fanShape.closePath();
  const fanGeo = new THREE.ShapeGeometry(fanShape, 18);
  const fanFront = normalizeForMerge(fanGeo);
  const fanBack = flipWinding(fanFront);
  backTranslate(fanBack, -0.008);
  fanGeo.dispose();
  b.add(fanFront, mats.windowGlass, [0, springY, zPos + 0.004]);
  b.add(fanBack, mats.windowGlass, [0, springY, zPos + 0.004]);

  // Transom crossbar & 5 radial gilt sunburst mullions inside the arch
  b.addBox([radius * 2, 0.055, 0.065], mats.giltGold, [0, springY, zPos]);
  for (let i = 1; i <= 5; i++) {
    const ang = (Math.PI * i) / 6;
    b.addBoxBeam(
      [Math.cos(ang) * 0.14, springY, zPos],
      [Math.cos(ang) * radius, springY + Math.sin(ang) * radius, zPos],
      0.032,
      0.05,
      mats.giltGold
    );
  }
  b.addCyl(0.14, 0.14, 0.055, 12, mats.giltGold, [0, springY + 0.03, zPos], [Math.PI / 2, 0, 0]);
}

function backTranslate(nonIdxGeo, dz) {
  nonIdxGeo.translate(0, 0, dz);
}

// ---------------------------------------------------------------------------
// 13. Royal Double Door (4.0m W x 5.2m H x 0.78m D, hinged animation clips)
// ---------------------------------------------------------------------------
function buildRoyalDoubleDoor(mats) {
  const root = new THREE.Group();
  root.name = 'VersaillesRoyalDoubleDoor';

  const frameStatic = new THREE.Group();
  frameStatic.name = 'DoorFrameStatic';
  root.add(frameStatic);

  const b = createBatchCollector();
  addVersaillesBayFrame(b, mats, {
    openingHalfW: 1.20,
    archSpringY: 3.55,
    dadoMode: 'stub',
    includeUpperKeystone: true,
  });

  // Marble & brass floor threshold plate (y = 0.0..0.025)
  b.addBox([2.56, 0.026, 0.56], mats.creamMarble, [0, 0.013, 0.0]);
  b.addBox([2.40, 0.012, 0.06], mats.giltGold, [0, 0.026, 0.04]);

  // Beveled stone doorway jambs & horizontal portal lintel transom (y = 3.52..3.64)
  for (const side of [-1, 1]) {
    b.addBox([0.14, 3.54, 0.42], mats.creamMarble, [side * 1.27, 1.77, 0.0]);
    b.addBox([0.04, 3.48, 0.45], mats.giltGold, [side * 1.21, 1.77, 0.0]);
  }
  b.addBox([2.48, 0.14, 0.46], mats.creamMarble, [0, 3.56, 0.0]);
  b.addBox([0.78, 0.045, 0.04], mats.cyanHolo, [0, 3.56, 0.24]);
  addGlazedArchFanlight(b, mats, 1.18, 3.63, 0.02);

  b.buildInto(frameStatic, 'DoorFrameStatic');

  // Hinged swinging door leaves (pivoted cleanly at outer jamb pins +-1.198, y=0, z=0.04)
  function buildDoorLeaf(side) {
    const isLeft = side < 0;
    const pivotX = isLeft ? -1.198 : 1.198;
    const dirToCenter = isLeft ? 1 : -1;
    const leafCenter = dirToCenter * 0.598; // spans 0..+-1.196 -> meets at x = +-0.002

    const leaf = new THREE.Group();
    leaf.name = isLeft ? 'DoorLeafLeft' : 'DoorLeafRight';
    leaf.position.set(pivotX, 0.0, 0.04);

    const db = createBatchCollector();
    // Main oak slab (1.192m W x 3.46m H x 0.085m D)
    db.addBox([1.192, 3.46, 0.085], mats.parquetOak, [leafCenter, 1.755, 0.0]);
    // Perimeter Rouge Royal stile border + gilt stile beading on BOTH sides
    for (const zFace of [-0.045, 0.045]) {
      db.addBox([1.00, 0.88, 0.022], mats.rossoMarble, [leafCenter, 0.60, zFace]);
      db.addBox([1.00, 1.64, 0.022], mats.rossoMarble, [leafCenter, 2.08, zFace]);
      db.addBox([1.06, 0.04, 0.030], mats.giltGold, [leafCenter, 1.05, zFace]);
      db.addBox([1.06, 0.04, 0.030], mats.giltGold, [leafCenter, 0.15, zFace]);
      db.addBox([1.06, 0.04, 0.030], mats.giltGold, [leafCenter, 2.91, zFace]);
      db.addBox([1.06, 0.04, 0.030], mats.giltGold, [leafCenter, 1.25, zFace]);
      db.addBox([0.04, 2.76, 0.030], mats.giltGold, [leafCenter - 0.51, 1.53, zFace]);
      db.addBox([0.04, 2.76, 0.030], mats.giltGold, [leafCenter + 0.51, 1.53, zFace]);
      // Ring pull handle & escutcheon near meeting edge
      const handleX = dirToCenter * 1.02;
      db.addBox([0.09, 0.24, 0.032], mats.giltGold, [handleX, 1.18, zFace]);
      db.add(new THREE.TorusGeometry(0.065, 0.016, 6, 14), mats.giltGold, [handleX, 1.13, zFace + Math.sign(zFace) * 0.03]);
      // Cyber-baroque mag-lock latch plate
      db.addBox([0.11, 0.16, 0.028], mats.aegisSteel, [dirToCenter * 1.13, 1.52, zFace]);
      db.addBox([0.045, 0.08, 0.034], mats.cyanHolo, [dirToCenter * 1.14, 1.52, zFace]);
      // Brass decorative rosette medallion per leaf
      db.addSunburst([leafCenter, 2.08, zFace + Math.sign(zFace) * 0.018], 0.22, 8, mats.giltGold, 0.028, 0.025);
    }

    db.buildInto(leaf, leaf.name);
    root.add(leaf);
    return leaf;
  }

  buildDoorLeaf(-1);
  buildDoorLeaf(1);

  // Embedded quaternion door swing clips (0 -> -105 deg left, 0 -> +105 deg right)
  function sampleSwingClip(name, duration, angleFn) {
    const fps = 30;
    const count = Math.round(duration * fps);
    const times = [];
    const qValsL = [];
    const qValsR = [];
    const q = new THREE.Quaternion();
    const yAxis = new THREE.Vector3(0, 1, 0);
    for (let i = 0; i <= count; i++) {
      const t = (i / count) * duration;
      times.push(t);
      const ang = angleFn(t / duration);
      q.setFromAxisAngle(yAxis, -ang);
      qValsL.push(q.x, q.y, q.z, q.w);
      q.setFromAxisAngle(yAxis, ang);
      qValsR.push(q.x, q.y, q.z, q.w);
    }
    return new THREE.AnimationClip(name, duration, [
      new THREE.QuaternionKeyframeTrack('DoorLeafLeft.quaternion', times, qValsL),
      new THREE.QuaternionKeyframeTrack('DoorLeafRight.quaternion', times, qValsR),
    ]);
  }

  const maxSwing = THREE.MathUtils.degToRad(105);
  const easeOutCubic = (u) => 1 - Math.pow(1 - Math.max(0, Math.min(1, u)), 3);
  const openClip = sampleSwingClip('doors_open', 0.90, (u) => maxSwing * easeOutCubic(u));
  const cycleClip = sampleSwingClip('doors_cycle', 4.00, (u) => {
    const t = u * 4.0;
    if (t < 0.80) return 0;
    if (t < 1.70) return maxSwing * easeOutCubic((t - 0.80) / 0.90);
    if (t < 3.10) return maxSwing;
    return maxSwing * (1 - easeOutCubic((t - 3.10) / 0.90));
  });

  return { scene: root, animations: [openClip, cycleClip] };
}

// ---------------------------------------------------------------------------
// 14. Arched French Window (4.0m W x 5.2m H x 0.78m D, open glazed light reveal)
// ---------------------------------------------------------------------------
function buildArchedFrenchWindow(mats) {
  const root = new THREE.Group();
  root.name = 'VersaillesArchedFrenchWindow';
  const b = createBatchCollector();

  addVersaillesBayFrame(b, mats, {
    openingHalfW: 1.14,
    archSpringY: 3.12,
    dadoMode: 'full',
    includeUpperKeystone: true,
  });

  // Stone window reveal cheeks (open through-wall so sunlit exterior streams through!)
  for (const side of [-1, 1]) {
    b.addBox([0.12, 2.08, 0.44], mats.creamMarble, [side * 1.19, 2.08, -0.02]);
  }

  // Twin translucent French casement glass panes (y = 1.09..3.12, x in [-1.14, 1.14])
  b.addBox([2.24, 2.02, 0.022], mats.windowGlass, [0, 2.10, 0.0]);
  // Arched fanlight glazing + radial gilt bars
  addGlazedArchFanlight(b, mats, 1.13, 3.12, 0.0);

  // Casement outer gilt stiles, horizontal muntins & central bronze espagnolette latch bar
  b.addBox([0.07, 2.04, 0.06], mats.giltGold, [-1.11, 2.10, 0.0]);
  b.addBox([0.07, 2.04, 0.06], mats.giltGold, [1.11, 2.10, 0.0]);
  b.addBox([2.28, 0.06, 0.065], mats.giltGold, [0, 1.12, 0.0]);
  b.addCyl(0.024, 0.024, 2.02, 8, mats.bronze, [0, 2.10, 0.02]);
  b.addBox([0.055, 0.18, 0.05], mats.giltGold, [0, 1.72, 0.035]);
  for (const mx of [-0.56, 0.56]) {
    b.addBox([0.035, 2.02, 0.045], mats.giltGold, [mx, 2.10, 0.0]);
  }
  for (const my of [1.62, 2.12, 2.62]) {
    b.addBox([2.22, 0.035, 0.045], mats.giltGold, [0, my, 0.0]);
  }

  b.buildInto(root, 'ArchedFrenchWindow');
  return root;
}

// ---------------------------------------------------------------------------
// 15. Balcony Tall Window (4.0m W x 5.2m H x 1.15m D, Juliet Balcony + Casement)
// ---------------------------------------------------------------------------
function buildBalconyTallWindow(mats) {
  const root = new THREE.Group();
  root.name = 'VersaillesBalconyTallWindow';
  const b = createBatchCollector();

  addVersaillesBayFrame(b, mats, {
    openingHalfW: 1.14,
    archSpringY: 3.12,
    dadoMode: 'stub',
    includeUpperKeystone: true,
  });

  // Floor threshold & stone jamb reveals
  b.addBox([2.40, 0.04, 0.54], mats.creamMarble, [0, 0.02, 0.0]);
  for (const side of [-1, 1]) {
    b.addBox([0.12, 3.12, 0.44], mats.creamMarble, [side * 1.19, 1.56, -0.02]);
  }

  // Lower marble & gilt French casement kick panels (y = 0.04..0.72)
  b.addBox([2.24, 0.68, 0.07], mats.creamMarble, [0, 0.38, 0.0]);
  b.addBox([2.06, 0.44, 0.085], mats.rossoMarble, [0, 0.38, 0.0]);
  b.addBox([2.24, 0.055, 0.09], mats.giltGold, [0, 0.72, 0.0]);

  // Tall French glass doors (y = 0.72..3.12) + arched fanlight
  b.addBox([2.24, 2.40, 0.022], mats.windowGlass, [0, 1.92, 0.0]);
  addGlazedArchFanlight(b, mats, 1.13, 3.12, 0.0);

  // Casement mullions & bronze center latch rod
  b.addBox([0.07, 3.08, 0.06], mats.giltGold, [-1.11, 1.58, 0.0]);
  b.addBox([0.07, 3.08, 0.06], mats.giltGold, [1.11, 1.58, 0.0]);
  b.addCyl(0.024, 0.024, 3.06, 8, mats.bronze, [0, 1.58, 0.03]);
  b.addBox([0.055, 0.18, 0.05], mats.giltGold, [0, 1.38, 0.05]);
  for (const mx of [-0.56, 0.56]) {
    b.addBox([0.035, 2.38, 0.045], mats.giltGold, [mx, 1.92, 0.0]);
  }
  for (const my of [1.32, 1.92, 2.52]) {
    b.addBox([2.22, 0.035, 0.045], mats.giltGold, [0, my, 0.0]);
  }

  // Cantilevered Cream Marble Juliet Balcony Slab (z = 0.24..0.90, y = 0.0..0.16) + Side Brackets
  b.addBox([2.72, 0.14, 0.68], mats.creamMarble, [0, 0.09, 0.56]);
  b.addBox([2.74, 0.03, 0.70], mats.giltGold, [0, 0.165, 0.56]);
  for (const cx of [-1.05, 0.0, 1.05]) {
    b.addBox([0.18, 0.12, 0.42], mats.creamMarble, [cx, 0.06, 0.50]);
  }

  // Baroque Dark Bronze & Gilt Balcony Railing (y = 0.18..1.08, enclosing z = 0.24..0.86)
  const topY = 1.04;
  // Front & side top handrails + bottom curb rails
  b.addBox([2.64, 0.05, 0.065], mats.giltGold, [0, topY, 0.85]);
  b.addBox([2.60, 0.035, 0.05], mats.bronze, [0, 0.22, 0.85]);
  for (const sx of [-1.29, 1.29]) {
    b.addBox([0.065, 0.05, 0.62], mats.giltGold, [sx, topY, 0.55]);
    b.addBox([0.05, 0.035, 0.60], mats.bronze, [sx, 0.22, 0.55]);
    // Corner newel stanchions with gilt spheres
    b.addBox([0.085, 0.90, 0.085], mats.bronze, [sx, 0.62, 0.85]);
    b.add(new THREE.SphereGeometry(0.062, 10, 8), mats.giltGold, [sx, 1.11, 0.85]);
    // Side pickets
    for (const pz of [0.42, 0.64]) {
      b.addCyl(0.016, 0.016, 0.80, 6, mats.bronze, [sx, 0.62, pz]);
    }
  }
  // Front bronze pickets & gilded central diamond filigree crest
  for (let i = -5; i <= 5; i++) {
    const px = i * 0.22;
    b.addCyl(0.016, 0.016, 0.80, 6, mats.bronze, [px, 0.62, 0.85]);
    if (i % 2 === 0 && Math.abs(i) < 5) {
      b.addBox([0.11, 0.11, 0.028], mats.giltGold, [px, 0.62, 0.855], [0, 0, Math.PI / 4]);
    }
  }

  b.buildInto(root, 'BalconyTallWindow');
  return root;
}

// ---------------------------------------------------------------------------
// 16. Armored Gate Door (4.0m W x 5.2m H x 0.86m D, bi-parting combat seal gate)
// ---------------------------------------------------------------------------
function buildArmoredGateDoor(mats) {
  const root = new THREE.Group();
  root.name = 'VersaillesArmoredGateDoor';

  const frameStatic = new THREE.Group();
  frameStatic.name = 'GateFrameStatic';
  root.add(frameStatic);

  const b = createBatchCollector();
  addVersaillesBayFrame(b, mats, {
    openingHalfW: 1.24,
    archSpringY: 3.55,
    dadoMode: 'stub',
    includeUpperKeystone: true,
  });

  // Heavy ballistic steel gate jambs, threshold track & cyan security beacons
  b.addBox([2.68, 0.032, 0.58], mats.aegisSteel, [0, 0.016, 0.0]);
  b.addBox([2.56, 0.012, 0.04], mats.cyanHolo, [0, 0.034, 0.08]);
  for (const side of [-1, 1]) {
    b.addBox([0.22, 3.66, 0.56], mats.aegisSteel, [side * 1.35, 1.83, 0.0]);
    b.addBox([0.06, 3.48, 0.58], mats.giltGold, [side * 1.25, 1.78, 0.0]);
    // Amber/cyan status beacons mounted on the flanking jambs
    b.addBox([0.10, 0.36, 0.12], mats.aegisSteel, [side * 1.36, 2.20, 0.30]);
    b.addBox([0.055, 0.16, 0.04], mats.cyanHolo, [side * 1.36, 2.26, 0.36]);
    b.addBox([0.055, 0.08, 0.04], mats.helionAmber, [side * 1.36, 2.09, 0.36]);
  }
  // Overhead steel operator housing & glazed arch fanlight
  b.addBox([3.72, 0.22, 0.62], mats.aegisSteel, [0, 3.58, 0.02]);
  b.addBox([1.20, 0.045, 0.05], mats.cyanHolo, [0, 3.58, 0.34]);
  addGlazedArchFanlight(b, mats, 1.20, 3.69, 0.02);

  b.buildInto(frameStatic, 'GateFrameStatic');

  // Bi-parting sliding blast gate leaves (closed at +-0.635, open at +-1.82)
  function buildGateLeaf(side) {
    const isLeft = side < 0;
    const leaf = new THREE.Group();
    leaf.name = isLeft ? 'GateLeafLeft' : 'GateLeafRight';
    leaf.position.set(isLeft ? -0.635 : 0.635, 0.0, 0.0);

    const gb = createBatchCollector();
    const seamSign = isLeft ? 1 : -1;

    // Armored ballistic leaf body (1.268m W x 3.46m H x 0.12m D)
    gb.addBox([1.268, 3.46, 0.12], mats.aegisSteel, [0, 1.75, 0.0]);
    // Recessed Rouge Royal & gilt decorative armor plates on both front and back faces
    for (const zFace of [-0.065, 0.065]) {
      gb.addBox([0.92, 2.86, 0.024], mats.rossoMarble, [seamSign * -0.05, 1.75, zFace]);
      gb.addBox([0.98, 0.05, 0.036], mats.giltGold, [seamSign * -0.05, 3.18, zFace]);
      gb.addBox([0.98, 0.05, 0.036], mats.giltGold, [seamSign * -0.05, 0.32, zFace]);
      // Gilded chevron armor ribs
      for (const cy of [0.85, 1.75, 2.65]) {
        gb.addBoxBeam(
          [-0.48, cy - 0.22, zFace + Math.sign(zFace) * 0.016],
          [0.42, cy + 0.18, zFace + Math.sign(zFace) * 0.016],
          0.045,
          0.032,
          mats.giltGold
        );
      }
      // Vertical cyan security seal light strip along center seam
      gb.addBox([0.024, 3.30, 0.035], mats.cyanHolo, [seamSign * 0.60, 1.75, zFace]);
      gb.addBox([0.055, 3.36, 0.025], mats.giltGold, [seamSign * 0.56, 1.75, zFace]);
      // Sunburst half-boss near meeting seam
      gb.addCyl(0.18, 0.18, 0.04, 14, mats.giltGold, [seamSign * 0.42, 1.75, zFace + Math.sign(zFace) * 0.015], [Math.PI / 2, 0, 0]);
    }

    gb.buildInto(leaf, leaf.name);
    root.add(leaf);
    return leaf;
  }

  buildGateLeaf(-1);
  buildGateLeaf(1);

  function sampleGateClip(name, duration, slideFn) {
    const fps = 30;
    const count = Math.round(duration * fps);
    const times = [];
    const valsL = [];
    const valsR = [];
    for (let i = 0; i <= count; i++) {
      const t = (i / count) * duration;
      times.push(t);
      const u = slideFn(t / duration);
      const xOff = THREE.MathUtils.lerp(0.635, 1.82, u);
      valsL.push(-xOff, 0, 0);
      valsR.push(xOff, 0, 0);
    }
    return new THREE.AnimationClip(name, duration, [
      new THREE.VectorKeyframeTrack('GateLeafLeft.position', times, valsL),
      new THREE.VectorKeyframeTrack('GateLeafRight.position', times, valsR),
    ]);
  }

  const easeOutCubic = (u) => 1 - Math.pow(1 - Math.max(0, Math.min(1, u)), 3);
  const openClip = sampleGateClip('gate_open', 0.80, easeOutCubic);
  const cycleClip = sampleGateClip('gate_cycle', 3.60, (u) => {
    const t = u * 3.6;
    if (t < 0.70) return 0;
    if (t < 1.50) return easeOutCubic((t - 0.70) / 0.80);
    if (t < 2.80) return 1;
    return 1 - easeOutCubic((t - 2.80) / 0.80);
  });

  return { scene: root, animations: [openClip, cycleClip] };
}

// ---------------------------------------------------------------------------
// 17. Orangerie Orange Tree (1.55m W x 2.85m H x 1.55m D)
// ---------------------------------------------------------------------------
function buildOrangerieTree(mats) {
  const root = new THREE.Group();
  root.name = 'VersaillesOrangerieTree';
  const b = createBatchCollector();

  // Classic Caisse de Versailles cream planter box on 4 feet with brass straps & corner finials
  for (const fx of [-0.56, 0.56]) {
    for (const fz of [-0.56, 0.56]) {
      b.addBox([0.16, 0.14, 0.16], mats.bronze, [fx, 0.07, fz]);
      b.addBox([0.14, 0.82, 0.14], mats.bronze, [fx, 0.55, fz]);
      b.add(new THREE.SphereGeometry(0.085, 8, 8), mats.giltGold, [fx, 1.03, fz]);
    }
  }
  b.addBox([1.18, 0.74, 1.18], mats.creamMarble, [0, 0.51, 0]);
  b.addBox([1.28, 0.08, 1.28], mats.giltGold, [0, 0.91, 0]);
  b.addBox([1.10, 0.06, 1.10], mats.gardenSoil, [0, 0.88, 0]);
  for (let s = 0; s < 4; s++) {
    const ang = (Math.PI * s) / 2;
    for (const bx of [-0.30, 0.0, 0.30]) {
      const rx = Math.cos(ang) * bx - Math.sin(ang) * 0.60;
      const rz = -Math.sin(ang) * bx + Math.cos(ang) * 0.60;
      b.addBox([0.055, 0.56, 0.03], mats.giltGold, [rx, 0.51, rz], [0, -ang, 0]);
    }
  }

  // Forked woody trunk & scaffold branches
  b.addCyl(0.085, 0.125, 0.96, 8, mats.bronze, [0, 1.36, 0]);
  const branchEnds = [
    [-0.32, 2.08, 0.18],
    [0.34, 2.12, -0.16],
    [0.08, 2.18, 0.30],
    [-0.14, 2.10, -0.28],
  ];
  for (const end of branchEnds) {
    b.addBoxBeam([0, 1.72, 0], end, 0.07, 0.07, mats.bronze);
  }

  // Lush rounded multi-cluster crown in GardenBoxwood + PalmFoliage
  const crownClusters = [
    [0.0, 2.38, 0.0, 0.44, mats.boxwood],
    [-0.36, 2.18, 0.18, 0.36, mats.palmFoliage],
    [0.38, 2.22, -0.15, 0.36, mats.boxwood],
    [0.10, 2.26, 0.36, 0.34, mats.palmFoliage],
    [-0.16, 2.20, -0.34, 0.35, mats.boxwood],
    [-0.26, 2.52, -0.16, 0.32, mats.palmFoliage],
    [0.24, 2.54, 0.20, 0.32, mats.boxwood],
    [0.0, 2.68, 0.0, 0.28, mats.palmFoliage],
  ];
  for (const [cx, cy, cz, r, mat] of crownClusters) {
    b.add(new THREE.IcosahedronGeometry(r, 1), mat, [cx, cy, cz]);
  }

  // 14 glossy Seville Oranges nestled visibly on outer canopy
  for (let i = 0; i < 14; i++) {
    const phi = Math.acos(1 - (2 * (i + 0.5)) / 14);
    const theta = Math.PI * (1 + Math.sqrt(5)) * i;
    const ox = Math.sin(phi) * Math.cos(theta) * 0.56;
    const oy = 2.32 + Math.cos(phi) * 0.36;
    const oz = Math.sin(phi) * Math.sin(theta) * 0.56;
    b.add(new THREE.OctahedronGeometry(0.058, 1), mats.citrusOrange, [ox, oy, oz]);
  }

  b.buildInto(root, 'OrangerieTree');
  return root;
}

// ---------------------------------------------------------------------------
// 18. Trimmed Hedge Wall (4.00m W x 1.35m H x 0.85m D)
// ---------------------------------------------------------------------------
function buildTrimmedHedgeWall(mats) {
  const root = new THREE.Group();
  root.name = 'VersaillesTrimmedHedgeWall';
  const b = createBatchCollector();

  // Cream marble garden curb trough + dark soil bed (y = 0..0.28)
  b.addBox([4.0, 0.24, 0.84], mats.creamMarble, [0, 0.12, 0]);
  b.addBox([3.86, 0.06, 0.70], mats.gardenSoil, [0, 0.25, 0]);
  b.addBox([3.992, 0.04, 0.86], mats.giltGold, [0, 0.22, 0]);

  // Sculpted French parterre beveled boxwood hedge body (y = 0.26..1.18)
  b.addBox([3.78, 0.82, 0.64], mats.boxwood, [0, 0.68, 0]);
  b.addBox([3.68, 0.14, 0.50], mats.palmFoliage, [0, 1.13, 0]);
  // Organic foliage dressing tufts along top crest & faces
  for (let i = -5; i <= 5; i++) {
    const hx = i * 0.34;
    b.add(new THREE.IcosahedronGeometry(0.20, 1), i % 2 === 0 ? mats.boxwood : mats.palmFoliage, [hx, 1.12, (i % 2) * 0.08]);
  }
  // Twin spherical boxwood end finials (y = 1.24)
  for (const fx of [-1.72, 1.72]) {
    b.add(new THREE.IcosahedronGeometry(0.24, 1), mats.boxwood, [fx, 1.14, 0]);
    b.addCyl(0.05, 0.06, 0.14, 8, mats.giltGold, [fx, 0.90, 0]);
  }

  // Central gilded Solterre garden plaque (front & back)
  for (const pz of [-0.43, 0.43]) {
    b.addBox([0.62, 0.14, 0.04], mats.rossoMarble, [0, 0.12, pz]);
    b.addBox([0.66, 0.03, 0.045], mats.giltGold, [0, 0.19, pz]);
    b.addBox([0.66, 0.03, 0.045], mats.giltGold, [0, 0.05, pz]);
  }

  b.buildInto(root, 'TrimmedHedgeWall');
  return root;
}

// ---------------------------------------------------------------------------
// 19. Royal Fern & Palm Urn (1.25m W x 1.85m H x 1.25m D)
// ---------------------------------------------------------------------------
function buildRoyalFernUrn(mats) {
  const root = new THREE.Group();
  root.name = 'VersaillesRoyalFernUrn';
  const b = createBatchCollector();

  // Interior palace marble & gilt chalice urn (y = 0..0.92)
  b.addBox([0.76, 0.16, 0.76], mats.creamMarble, [0, 0.08, 0]);
  const urnProfile = [
    [0.24, 0.16],
    [0.24, 0.22],
    [0.10, 0.30],
    [0.14, 0.42],
    [0.36, 0.68],
    [0.32, 0.84],
    [0.38, 0.92],
    [0.30, 0.92],
    [0.26, 0.78],
  ];
  b.addLathe(urnProfile, 14, mats.creamMarble, [0, 0, 0]);
  b.add(new THREE.TorusGeometry(0.36, 0.028, 6, 16), mats.giltGold, [0, 0.90, 0], [Math.PI / 2, 0, 0]);
  b.addCyl(0.28, 0.24, 0.08, 12, mats.gardenSoil, [0, 0.84, 0]);
  for (const sx of [-1, 1]) {
    b.addTube(
      [
        [sx * 0.30, 0.56, 0],
        [sx * 0.44, 0.68, 0],
        [sx * 0.42, 0.84, 0],
        [sx * 0.33, 0.88, 0],
      ],
      8,
      0.024,
      6,
      mats.giltGold
    );
  }

  // 16 Arching 2-tier palm & sword-fern fronds (curved Tube stems + fanned tapered blades)
  function addFrondRing(count, baseY, spreadR, apexY, tipY, mat, angleOff) {
    for (let i = 0; i < count; i++) {
      const ang = (Math.PI * 2 * i) / count + angleOff;
      const ca = Math.cos(ang);
      const sa = Math.sin(ang);
      const pts = [
        [ca * 0.08, baseY, sa * 0.08],
        [ca * (spreadR * 0.48), apexY, sa * (spreadR * 0.48)],
        [ca * spreadR, tipY, sa * spreadR],
      ];
      b.addTube(pts, 6, 0.014, 4, mats.boxwood);
      // Leaf blade ribbon mid-frond & tip
      const mx = ca * (spreadR * 0.66);
      const mz = sa * (spreadR * 0.66);
      const my = (apexY + tipY) * 0.5 + 0.04;
      b.addBox([0.16, 0.018, 0.52], mat, [mx, my, mz], [-0.42, -ang + Math.PI / 2, 0]);
    }
  }

  addFrondRing(10, 0.86, 0.62, 1.38, 1.06, mats.palmFoliage, 0);
  addFrondRing(6, 0.90, 0.42, 1.66, 1.48, mats.boxwood, Math.PI / 6);

  b.buildInto(root, 'RoyalFernUrn');
  return root;
}

// ---------------------------------------------------------------------------
// 20. Rose Trellis Arch (2.20m W x 3.10m H x 0.72m D)
// ---------------------------------------------------------------------------
function buildRoseTrellisArch(mats) {
  const root = new THREE.Group();
  root.name = 'VersaillesRoseTrellisArch';
  const b = createBatchCollector();

  // Twin cream marble & gilt planter troughs at feet (x = +-0.86, y = 0..0.46)
  for (const px of [-0.86, 0.86]) {
    b.addBox([0.52, 0.42, 0.72], mats.creamMarble, [px, 0.21, 0]);
    b.addBox([0.56, 0.06, 0.76], mats.giltGold, [px, 0.44, 0]);
    b.addBox([0.42, 0.04, 0.60], mats.gardenSoil, [px, 0.43, 0]);
    // Twin vertical dark-bronze trellis uprights per side
    for (const dz of [-0.22, 0.22]) {
      b.addCyl(0.025, 0.025, 1.85, 6, mats.bronze, [px, 1.34, dz]);
    }
    // Diagonal lattice rungs on side uprights
    for (let h = 0; h < 4; h++) {
      const y0 = 0.58 + h * 0.40;
      b.addBoxBeam([px, y0, -0.22], [px, y0 + 0.36, 0.22], 0.02, 0.02, mats.giltGold);
      b.addBoxBeam([px, y0 + 0.36, -0.22], [px, y0, 0.22], 0.02, 0.02, mats.giltGold);
    }
  }

  // Semicircular bronze & gilt lattice arch (center y = 2.24, radius = 0.86)
  const archR = 0.86;
  for (let i = 0; i < 12; i++) {
    const a0 = (Math.PI * i) / 12;
    const a1 = (Math.PI * (i + 1)) / 12;
    for (const dz of [-0.22, 0.22]) {
      b.addBoxBeam(
        [Math.cos(a0) * archR, 2.24 + Math.sin(a0) * archR, dz],
        [Math.cos(a1) * archR, 2.24 + Math.sin(a1) * archR, dz],
        0.04,
        0.04,
        mats.bronze
      );
    }
    if (i % 2 === 0) {
      b.addBoxBeam(
        [Math.cos(a0) * archR, 2.24 + Math.sin(a0) * archR, -0.22],
        [Math.cos(a1) * archR, 2.24 + Math.sin(a1) * archR, 0.22],
        0.022,
        0.022,
        mats.giltGold
      );
    }
  }
  // Sunburst finial crowning arch apex (y = 3.10)
  b.addSunburst([0, 3.04, 0], 0.20, 8, mats.giltGold, 0.03, 0.045);

  // Climbing vine clusters & 22 VersaillesRoseBlossom crimson rose blooms
  for (let s = 0; s <= 14; s++) {
    const t = s / 14;
    let vx, vy;
    if (t < 0.28) {
      const k = t / 0.28;
      vx = -0.86 + Math.sin(k * 9) * 0.06;
      vy = 0.56 + k * 1.68;
    } else if (t <= 0.72) {
      const k = (t - 0.28) / 0.44;
      const ang = Math.PI * (1 - k);
      vx = Math.cos(ang) * archR;
      vy = 2.24 + Math.sin(ang) * archR;
    } else {
      const k = (t - 0.72) / 0.28;
      vx = 0.86 + Math.sin(k * 9) * 0.06;
      vy = 2.24 - k * 1.68;
    }
    const vz = ((s % 2) * 2 - 1) * 0.22;
    b.add(new THREE.IcosahedronGeometry(0.16, 1), s % 2 === 0 ? mats.boxwood : mats.palmFoliage, [vx, vy, vz]);
    b.add(new THREE.DodecahedronGeometry(0.065, 0), mats.roseBlossom, [vx * 1.04, vy + 0.04, vz + Math.sign(vz || 1) * 0.14]);
    if (s % 2 === 1) {
      b.add(new THREE.DodecahedronGeometry(0.055, 0), mats.roseBlossom, [vx * 0.96, vy - 0.05, -vz * 1.05]);
    }
  }

  b.buildInto(root, 'RoseTrellisArch');
  return root;
}

// ---------------------------------------------------------------------------
// 21. Spiral Cypress Planter (1.05m W x 2.95m H x 1.05m D)
// ---------------------------------------------------------------------------
function buildSpiralCypressPlanter(mats) {
  const root = new THREE.Group();
  root.name = 'VersaillesSpiralCypressPlanter';
  const b = createBatchCollector();

  // Octagonal cream & Rouge Royal marble planter + gilt rim & soil bed (y = 0..0.72)
  b.addCyl(0.52, 0.54, 0.14, 8, mats.creamMarble, [0, 0.07, 0], [0, Math.PI / 8, 0]);
  b.addCyl(0.44, 0.46, 0.44, 8, mats.rossoMarble, [0, 0.36, 0], [0, Math.PI / 8, 0]);
  b.addCyl(0.50, 0.46, 0.12, 8, mats.creamMarble, [0, 0.64, 0], [0, Math.PI / 8, 0]);
  b.add(new THREE.TorusGeometry(0.49, 0.028, 6, 8), mats.giltGold, [0, 0.69, 0], [Math.PI / 2, 0, Math.PI / 8]);
  b.addCyl(0.40, 0.38, 0.06, 8, mats.gardenSoil, [0, 0.67, 0]);

  // Central woody trunk up to apex (y = 0.68..2.85)
  b.addCyl(0.035, 0.085, 2.08, 8, mats.bronze, [0, 1.72, 0]);
  // Lower basal shrub skirt
  b.addCyl(0.32, 0.38, 0.24, 12, mats.boxwood, [0, 0.80, 0]);

  // 28 overlapping spiral-trimmed foliage clusters spiraling 3.5 turns upward to a pointed apex
  const totalSteps = 28;
  for (let i = 0; i < totalSteps; i++) {
    const t = i / (totalSteps - 1);
    const angle = t * Math.PI * 2 * 3.5;
    const cy = 0.88 + t * 1.92;
    const spiralR = THREE.MathUtils.lerp(0.24, 0.02, Math.pow(t, 0.92));
    const puffR = THREE.MathUtils.lerp(0.19, 0.075, Math.pow(t, 0.85));
    const mat = i % 3 === 0 ? mats.palmFoliage : mats.boxwood;
    b.add(
      new THREE.IcosahedronGeometry(puffR, 1),
      mat,
      [Math.cos(angle) * spiralR, cy, Math.sin(angle) * spiralR]
    );
  }
  // Sharp conical top tip
  b.add(new THREE.ConeGeometry(0.09, 0.26, 8), mats.palmFoliage, [0, 2.86, 0]);

  b.buildInto(root, 'SpiralCypressPlanter');
  return root;
}

// ---------------------------------------------------------------------------
// Export All 21 Assets
// ---------------------------------------------------------------------------
function validateAsset(scene) {
  scene.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(scene);
  let tris = 0;
  let meshes = 0;
  let hasNaN = false;
  const matNames = new Set();

  scene.traverse((obj) => {
    if (!obj.isMesh) return;
    meshes++;
    matNames.add(obj.material?.name || 'unnamed');
    const pos = obj.geometry.attributes.position;
    tris += obj.geometry.index ? obj.geometry.index.count / 3 : pos.count / 3;
    for (let i = 0; i < pos.array.length; i++) {
      if (!Number.isFinite(pos.array[i])) {
        hasNaN = true;
        break;
      }
    }
  });

  if (hasNaN) throw new Error(`NaN vertex detected in ${scene.name}`);
  const size = new THREE.Vector3();
  box.getSize(size);
  return {
    meshes,
    tris: Math.round(tris),
    materials: matNames.size,
    size: size.toArray().map((v) => Number(v.toFixed(2))),
    minY: Number(box.min.y.toFixed(3)),
    maxY: Number(box.max.y.toFixed(3)),
  };
}

const ASSETS = [
  ['versailles_mirror_arcade_wall.glb', buildMirrorArcadeWall],
  ['versailles_fluted_column.glb', buildFlutedColumn],
  ['versailles_parquet_floor_tile.glb', buildParquetFloorTile],
  ['versailles_gilded_balustrade.glb', buildGildedBalustrade],
  ['versailles_crystal_chandelier.glb', buildCrystalChandelier],
  ['versailles_sun_king_throne_dais.glb', buildSunKingThroneDais],
  ['versailles_grand_fountain_basin.glb', buildGrandFountainBasin],
  ['versailles_solar_shield_barricade.glb', buildSolarShieldBarricade],
  ['versailles_helion_candelabra_pylon.glb', buildHelionCandelabraPylon],
  ['versailles_royal_urn_plinth.glb', buildRoyalUrnPlinth],
  ['versailles_topiary_planter.glb', buildTopiaryPlanter],
  ['versailles_velvet_banner_stand.glb', buildVelvetBannerStand],
  ['versailles_royal_double_door.glb', buildRoyalDoubleDoor],
  ['versailles_arched_french_window.glb', buildArchedFrenchWindow],
  ['versailles_balcony_tall_window.glb', buildBalconyTallWindow],
  ['versailles_armored_gate_door.glb', buildArmoredGateDoor],
  ['versailles_orangerie_tree.glb', buildOrangerieTree],
  ['versailles_trimmed_hedge_wall.glb', buildTrimmedHedgeWall],
  ['versailles_royal_fern_urn.glb', buildRoyalFernUrn],
  ['versailles_rose_trellis_arch.glb', buildRoseTrellisArch],
  ['versailles_spiral_cypress_planter.glb', buildSpiralCypressPlanter],
];

const mats = buildVersaillesMaterials();
const exporter = new GLTFExporter();
await fs.mkdir(OUT_DIR, { recursive: true });

for (const [filename, buildFn] of ASSETS) {
  const built = buildFn(mats);
  const scene = built?.scene || built;
  const animations = built?.animations || [];
  const stats = validateAsset(scene);
  stats.clips = animations.map((c) => `${c.name} (${c.duration}s)`);
  const glb = await exporter.parseAsync(scene, {
    binary: true,
    onlyVisible: true,
    animations,
  });
  const outPath = path.join(OUT_DIR, filename);
  await fs.writeFile(outPath, Buffer.from(glb));
  console.log(`EXPORTED ${filename} (${(glb.byteLength / 1024).toFixed(1)} KB):`, stats);
}
