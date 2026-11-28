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
const OUT_DIR = path.resolve(here, '../../src/ui/assets');
const CAR_GLB = path.join(OUT_DIR, 'sanctum_elevator_car.glb');
const BAY_GLB = path.join(OUT_DIR, 'sanctum_elevator_shaft_bay.glb');

// ---------------------------------------------------------------------------
// Procedural 256x256 PBR Textures & Sanctum Materials
// ---------------------------------------------------------------------------
function hashNoise(x, y) {
  const n = Math.sin(x * 12.9898 + y * 78.233) * 43758.5453;
  return n - Math.floor(n);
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

function buildSanctumMaterials() {
  const brushTex = makeTexture(256, (u, v, x, y) => {
    const streak = Math.sin(v * Math.PI * 48) * 3.5 + (hashNoise(x * 0.15, y * 1.4) - 0.5) * 14;
    const seam = u < 0.025 || v < 0.025 ? -10 : 0;
    const base = 242 + streak + seam;
    return [base, base, base + 2, 255];
  }, true, 2);

  const brushRoughTex = makeTexture(256, (u, v, x, y) => {
    const grain = (hashNoise(x * 0.25, y * 1.2) - 0.5) * 46;
    const edgeWear = u < 0.04 || u > 0.96 || v < 0.04 || v > 0.96 ? -26 : 0;
    const g = 185 + grain + edgeWear;
    return [g, g, g, 255];
  }, false, 2);

  const grateTex = makeTexture(256, (u, v, x, y) => {
    const gx = (u * 8) % 1;
    const gy = (v * 8) % 1;
    const dx = Math.abs(gx - 0.5);
    const dy = Math.abs(gy - 0.5);
    const tread = Math.abs(dx - dy) < 0.11 && dx + dy < 0.52 ? 42 : 0;
    const slot = gx < 0.14 || gy < 0.14 ? -30 : 0;
    const grit = (hashNoise(x * 0.5, y * 0.5) - 0.5) * 14;
    const c = 190 + tread + slot + grit;
    return [c, c + 2, c + 5, 255];
  }, true, 4);

  const grateRoughTex = makeTexture(256, (u, v, x, y) => {
    const gx = (u * 8) % 1;
    const gy = (v * 8) % 1;
    const dx = Math.abs(gx - 0.5);
    const dy = Math.abs(gy - 0.5);
    const raised = Math.abs(dx - dy) < 0.11 && dx + dy < 0.52 ? 120 : 210;
    const n = (hashNoise(x * 0.4, y * 0.4) - 0.5) * 24;
    const g = raised + n;
    return [g, g, g, 255];
  }, false, 4);

  const brassTex = makeTexture(256, (u, v, x, y) => {
    const brush = Math.sin(u * Math.PI * 24) * 5 + (hashNoise(x * 0.9, y * 0.2) - 0.5) * 12;
    const patina = (u < 0.05 || v < 0.05) ? -22 : 0;
    return [244 + brush + patina, 232 + brush + patina, 210 + patina, 255];
  }, true, 2);

  const gunmetal = new THREE.MeshStandardMaterial({
    name: 'SanctumGunmetal',
    color: 0x1b1f27,
    map: brushTex,
    roughnessMap: brushRoughTex,
    metalness: 0.78,
    roughness: 0.48,
  });

  const floorGrate = new THREE.MeshStandardMaterial({
    name: 'CarFloorGrate',
    color: 0x181c24,
    map: grateTex,
    roughnessMap: grateRoughTex,
    metalness: 0.72,
    roughness: 0.52,
  });

  const trimSteel = new THREE.MeshStandardMaterial({
    name: 'AegisTrimSteel',
    color: 0x566070,
    map: brushTex,
    roughnessMap: brushRoughTex,
    metalness: 0.85,
    roughness: 0.34,
  });

  const royalBrass = new THREE.MeshStandardMaterial({
    name: 'RoyalBrassGold',
    color: 0xc89f4b,
    map: brassTex,
    metalness: 0.86,
    roughness: 0.34,
  });

  const crimsonGlow = new THREE.MeshStandardMaterial({
    name: 'CrimsonHelionGlow',
    color: 0xff2638,
    emissive: 0xff1e30,
    emissiveIntensity: 2.4,
    metalness: 0.15,
    roughness: 0.28,
  });

  const warmLamp = new THREE.MeshStandardMaterial({
    name: 'WarmSanctumLamp',
    color: 0xffe4b0,
    emissive: 0xffd588,
    emissiveIntensity: 2.2,
    metalness: 0.05,
    roughness: 0.22,
  });

  const armoredGlass = new THREE.MeshStandardMaterial({
    name: 'ArmoredGlass',
    color: 0x6b88a4,
    metalness: 0.1,
    roughness: 0.12,
    transparent: true,
    opacity: 0.16,
    depthWrite: false,
  });

  return {
    gunmetal,
    floorGrate,
    trimSteel,
    royalBrass,
    crimsonGlow,
    warmLamp,
    armoredGlass,
  };
}

// ---------------------------------------------------------------------------
// Geometry Batching Helpers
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

  function addStrut(aArr, bArr, radius, segs, material) {
    const a = new THREE.Vector3(...aArr);
    const b = new THREE.Vector3(...bArr);
    const dir = new THREE.Vector3().subVectors(b, a);
    const len = dir.length();
    if (len < 1e-5) return;
    const cyl = new THREE.CylinderGeometry(radius, radius, len, segs, 1, false);
    const norm = normalizeForMerge(cyl);
    cyl.dispose();
    const mid = a.clone().add(b).multiplyScalar(0.5);
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
    mat4.compose(mid, q, new THREE.Vector3(1, 1, 1));
    norm.applyMatrix4(mat4);
    if (!buckets.has(material)) buckets.set(material, []);
    buckets.get(material).push(norm);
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

  function buildInto(parent, prefix) {
    // Keep opaque meshes before transparent glass so alpha sorts reliably.
    const sorted = [...buckets.entries()].sort((a, b) => Number(a[0].transparent) - Number(b[0].transparent));
    for (const [material, geos] of sorted) {
      const merged = mergeGeometries(geos, false);
      for (const g of geos) g.dispose();
      if (!merged) throw new Error(`Failed to merge geometry batch for ${material.name}`);
      const mesh = new THREE.Mesh(merged, material);
      mesh.name = `${prefix}_${material.name}`;
      mesh.castShadow = !material.transparent;
      mesh.receiveShadow = true;
      parent.add(mesh);
    }
  }

  return { add, addBox, addCyl, addStrut, addBoxBeam, buildInto };
}

// ---------------------------------------------------------------------------
// Asset 1: Sanctum Hoist Elevator Car (Floor top strictly at y = 0.0)
// ---------------------------------------------------------------------------
function buildElevatorCarScene(mats) {
  const root = new THREE.Group();
  root.name = 'ElevatorCar';

  const carStatic = new THREE.Group();
  carStatic.name = 'CarStatic';
  root.add(carStatic);

  const b = createBatchCollector();

  // 1. Floor Deck (y = -0.18..0.0) + Under-Car Chassis & Corner Dampers (y = -0.34..-0.18)
  b.addBox([2.80, 0.16, 2.80], mats.gunmetal, [0, -0.10, 0]);
  b.addBox([2.56, 0.024, 2.52], mats.floorGrate, [0, -0.012, -0.02]);
  // Front door threshold sill & crimson safety bar
  b.addBox([2.56, 0.028, 0.14], mats.trimSteel, [0, -0.014, 1.32]);
  b.addBox([2.36, 0.008, 0.028], mats.crimsonGlow, [0, 0.004, 1.24]);
  // Perimeter brushed floor curb trim
  b.addBox([2.56, 0.04, 0.07], mats.trimSteel, [0, 0.015, -1.27]);
  b.addBox([0.07, 0.04, 2.52], mats.trimSteel, [-1.27, 0.015, -0.02]);
  b.addBox([0.07, 0.04, 2.52], mats.trimSteel, [1.27, 0.015, -0.02]);
  // Under-car I-beam chassis + corner hydraulic dampers
  b.addBox([2.64, 0.12, 0.16], mats.trimSteel, [0, -0.24, -0.95]);
  b.addBox([2.64, 0.12, 0.16], mats.trimSteel, [0, -0.24, 0.95]);
  b.addBox([0.16, 0.12, 2.56], mats.trimSteel, [-0.95, -0.24, 0]);
  b.addBox([0.16, 0.12, 2.56], mats.trimSteel, [0.95, -0.24, 0]);
  for (const cx of [-1.18, 1.18]) {
    for (const cz of [-1.18, 1.18]) {
      b.addCyl(0.085, 0.095, 0.16, 12, mats.gunmetal, [cx, -0.26, cz]);
      b.addCyl(0.055, 0.055, 0.08, 12, mats.royalBrass, [cx, -0.30, cz]);
    }
  }

  // 2. Four Chamfered Corner Columns (front columns set at z = 1.19 behind z = 1.32 door plane!)
  const cols = [
    [-1.29, -1.29],
    [1.29, -1.29],
    [-1.29, 1.19],
    [1.29, 1.19],
  ];
  for (const [cx, cz] of cols) {
    b.addCyl(0.115, 0.125, 2.56, 8, mats.gunmetal, [cx, 1.28, cz], [0, Math.PI / 8, 0]);
    // Brass base/mid/capital rings
    b.addCyl(0.132, 0.132, 0.06, 8, mats.royalBrass, [cx, 0.09, cz], [0, Math.PI / 8, 0]);
    b.addCyl(0.132, 0.132, 0.045, 8, mats.royalBrass, [cx, 0.94, cz], [0, Math.PI / 8, 0]);
    b.addCyl(0.145, 0.12, 0.11, 8, mats.trimSteel, [cx, 2.48, cz], [0, Math.PI / 8, 0]);
    b.addCyl(0.148, 0.148, 0.035, 8, mats.royalBrass, [cx, 2.41, cz], [0, Math.PI / 8, 0]);
  }

  // 3. Side Walls (x = +-1.33, y = 0..2.58, z = -1.28..1.20)
  for (const side of [-1, 1]) {
    const wx = side * 1.33;
    const inSign = -side; // points toward car interior (x=0)
    // Outer backing slab
    b.addBox([0.11, 2.58, 2.52], mats.gunmetal, [wx, 1.29, -0.04]);
    // Recessed lower armored wainscoting panels
    b.addBox([0.04, 0.80, 2.28], mats.trimSteel, [wx + inSign * 0.05, 0.43, -0.04]);
    b.addBox([0.03, 0.055, 2.30], mats.royalBrass, [wx + inSign * 0.06, 0.86, -0.04]);
    // Brass handrail with standoff brackets
    const railX = wx + inSign * 0.11;
    b.addCyl(0.022, 0.022, 2.10, 12, mats.royalBrass, [railX, 0.98, -0.04], [Math.PI / 2, 0, 0]);
    for (const rz of [-0.95, 0.0, 0.85]) {
      b.addCyl(0.016, 0.016, 0.075, 10, mats.trimSteel, [wx + inSign * 0.075, 0.98, rz], [0, 0, Math.PI / 2]);
      b.addCyl(0.032, 0.032, 0.016, 10, mats.royalBrass, [wx + inSign * 0.048, 0.98, rz], [0, 0, Math.PI / 2]);
    }
    // Upper gothic coffer bays (3 bays divided by slim ribs + arched pointed crown)
    for (const ribZ of [-0.82, -0.04, 0.74]) {
      b.addBox([0.055, 1.56, 0.065], mats.trimSteel, [wx + inSign * 0.052, 1.72, ribZ]);
      b.addBox([0.03, 0.04, 0.08], mats.royalBrass, [wx + inSign * 0.07, 1.72, ribZ]);
    }
    for (const bayZ of [-0.43, 0.35]) {
      b.addBox([0.02, 1.38, 0.64], mats.gunmetal, [wx + inSign * 0.058, 1.72, bayZ]);
      // Angled gothic lancet top frame bars
      b.addBoxBeam([wx + inSign * 0.065, 2.26, bayZ - 0.30], [wx + inSign * 0.065, 2.42, bayZ], 0.028, 0.032, mats.royalBrass);
      b.addBoxBeam([wx + inSign * 0.065, 2.26, bayZ + 0.30], [wx + inSign * 0.065, 2.42, bayZ], 0.028, 0.032, mats.royalBrass);
    }
  }

  // Interior Floor Control Console on Right Wall Front Jamb (x = +1.24, y = 1.15..1.56, z = 0.88)
  b.addBox([0.055, 0.44, 0.22], mats.trimSteel, [1.26, 1.35, 0.88]);
  b.addBox([0.035, 0.38, 0.17], mats.gunmetal, [1.242, 1.35, 0.88]);
  b.addBox([0.018, 0.14, 0.07], mats.crimsonGlow, [1.228, 1.44, 0.88]);
  for (let i = 0; i < 4; i++) {
    const by = 1.21 + i * 0.042;
    b.addCyl(0.013, 0.013, 0.018, 10, i === 2 ? mats.crimsonGlow : mats.royalBrass, [1.224, by, 0.855], [0, 0, Math.PI / 2]);
    b.addCyl(0.013, 0.013, 0.018, 10, mats.royalBrass, [1.224, by, 0.905], [0, 0, Math.PI / 2]);
  }

  // 4. Hero Back Wall (z = -1.33): Central Monolith, Crimson Louvered Channels, Lower Grille & Brass Crest
  b.addBox([2.64, 2.58, 0.12], mats.gunmetal, [0, 1.29, -1.35]);
  // Central armored monolith spine
  b.addBox([1.28, 2.44, 0.06], mats.trimSteel, [0, 1.26, -1.275]);
  b.addBox([1.14, 2.30, 0.04], mats.gunmetal, [0, 1.26, -1.25]);
  // Lower ventilated kick grille (y = 0.10..0.58)
  b.addBox([1.02, 0.46, 0.04], mats.trimSteel, [0, 0.34, -1.23]);
  for (let s = 0; s < 6; s++) {
    b.addBox([0.92, 0.025, 0.05], mats.gunmetal, [0, 0.16 + s * 0.072, -1.22]);
  }
  // Dual vertical recessed CrimsonHelionGlow channels behind horizontal steel louver slats
  for (const sx of [-0.74, 0.74]) {
    b.addBox([0.14, 2.28, 0.04], mats.gunmetal, [sx, 1.28, -1.27]);
    b.addBox([0.072, 2.18, 0.025], mats.crimsonGlow, [sx, 1.28, -1.26]);
    b.addBox([0.024, 2.24, 0.05], mats.royalBrass, [sx - 0.078, 1.28, -1.25]);
    b.addBox([0.024, 2.24, 0.05], mats.royalBrass, [sx + 0.078, 1.28, -1.25]);
    for (let l = 0; l < 11; l++) {
      const ly = 0.28 + l * 0.20;
      b.addBox([0.11, 0.024, 0.036], mats.gunmetal, [sx, ly, -1.236], [0.22, 0, 0]);
    }
  }
  // Upper-center Sanctum Diamond-Arch Brass Crest (y = 1.98..2.40, framing cleanly above a 1.8m hero head)
  const crestZ = -1.215;
  b.addBoxBeam([-0.24, 2.18, crestZ], [0, 2.40, crestZ], 0.032, 0.032, mats.royalBrass);
  b.addBoxBeam([0.24, 2.18, crestZ], [0, 2.40, crestZ], 0.032, 0.032, mats.royalBrass);
  b.addBoxBeam([-0.24, 2.18, crestZ], [0, 1.96, crestZ], 0.032, 0.032, mats.royalBrass);
  b.addBoxBeam([0.24, 2.18, crestZ], [0, 1.96, crestZ], 0.032, 0.032, mats.royalBrass);
  // Clean miter junction bosses at top, bottom, and side diamond tips
  b.addBox([0.048, 0.048, 0.038], mats.royalBrass, [0, 2.40, crestZ], [0, 0, Math.PI / 4]);
  b.addBox([0.048, 0.048, 0.038], mats.royalBrass, [0, 1.96, crestZ], [0, 0, Math.PI / 4]);
  b.addBoxBeam([-0.52, 2.18, crestZ], [-0.24, 2.18, crestZ], 0.024, 0.026, mats.royalBrass);
  b.addBoxBeam([0.24, 2.18, crestZ], [0.52, 2.18, crestZ], 0.024, 0.026, mats.royalBrass);
  b.addBox([0.07, 0.07, 0.028], mats.crimsonGlow, [0, 2.18, crestZ + 0.005], [0, 0, Math.PI / 4]);

  // 5. Coffered Ceiling Vault + Louvered Lamp + Hoist Roof Superstructure (y = 2.58..3.16)
  b.addBox([2.80, 0.18, 2.74], mats.gunmetal, [0, 2.67, -0.05]);
  // Ceiling perimeter coffer frame & diagonal cross-ribs
  b.addBox([2.50, 0.06, 0.14], mats.trimSteel, [0, 2.56, -1.16]);
  b.addBox([2.50, 0.06, 0.14], mats.trimSteel, [0, 2.56, 1.06]);
  b.addBox([0.14, 0.06, 2.34], mats.trimSteel, [-1.18, 2.56, -0.05]);
  b.addBox([0.14, 0.06, 2.34], mats.trimSteel, [1.18, 2.56, -0.05]);
  b.addBoxBeam([-1.18, 2.57, -1.16], [1.18, 2.57, 1.06], 0.045, 0.04, mats.trimSteel);
  b.addBoxBeam([1.18, 2.57, -1.16], [-1.18, 2.57, 1.06], 0.045, 0.04, mats.trimSteel);
  // Warm Sanctum Lamp Diffuser + Baffles
  b.addBox([1.34, 0.05, 0.64], mats.trimSteel, [0, 2.575, -0.06]);
  b.addBox([1.24, 0.03, 0.54], mats.warmLamp, [0, 2.56, -0.06]);
  for (let i = -2; i <= 2; i++) {
    b.addBox([0.024, 0.045, 0.56], mats.gunmetal, [i * 0.24, 2.548, -0.06]);
  }
  b.addBox([1.28, 0.02, 0.03], mats.royalBrass, [0, 2.55, -0.34]);
  b.addBox([1.28, 0.02, 0.03], mats.royalBrass, [0, 2.55, 0.22]);

  // Hoist Crosshead & Dual Pulley Sheaves (roof y = 2.76..3.16)
  b.addBox([2.74, 0.16, 0.26], mats.trimSteel, [0, 2.84, -0.25]);
  b.addBox([0.24, 0.12, 2.40], mats.gunmetal, [-0.95, 2.82, -0.05]);
  b.addBox([0.24, 0.12, 2.40], mats.gunmetal, [0.95, 2.82, -0.05]);
  for (const px of [-0.56, 0.56]) {
    // Bracket cheeks + pulley wheel
    b.addBox([0.04, 0.28, 0.36], mats.trimSteel, [px - 0.06, 2.98, -0.25]);
    b.addBox([0.04, 0.28, 0.36], mats.trimSteel, [px + 0.06, 2.98, -0.25]);
    b.addCyl(0.18, 0.18, 0.07, 16, mats.royalBrass, [px, 3.00, -0.25], [0, 0, Math.PI / 2]);
    b.add(new THREE.TorusGeometry(0.175, 0.022, 8, 16), mats.gunmetal, [px, 3.00, -0.25], [0, Math.PI / 2, 0]);
    b.addCyl(0.04, 0.04, 0.18, 10, mats.trimSteel, [px, 3.00, -0.25], [0, 0, Math.PI / 2]);
  }
  // 4 Cable anchor shackles + Side guide shoes
  for (const sx of [-1.42, 1.42]) {
    b.addBox([0.16, 0.22, 0.26], mats.trimSteel, [sx, 2.84, -0.25]);
    b.addBox([0.14, 0.16, 0.22], mats.royalBrass, [sx, 0.02, -0.25]);
  }
  for (const ax of [-0.95, 0.95]) {
    for (const az of [-0.75, 0.55]) {
      b.addCyl(0.042, 0.055, 0.12, 10, mats.royalBrass, [ax, 2.92, az]);
    }
  }

  // 6. Front Portal Header & Cantilevered Pneumatic Door Operator Track (z = 1.24..1.38)
  // Door clear opening: x in [-1.20, 1.20], y in [0.0, 2.50]. Track sits ABOVE y = 2.50 so doors glide cleanly at z = 1.32!
  b.addBox([2.80, 0.22, 0.24], mats.gunmetal, [0, 2.63, 1.24]);
  b.addBox([5.08, 0.10, 0.14], mats.trimSteel, [0, 2.53, 1.32]);
  // Floor Elevation Indicator Bezel above portal center
  b.addBox([0.68, 0.14, 0.06], mats.trimSteel, [0, 2.66, 1.37]);
  b.addBox([0.62, 0.09, 0.03], mats.royalBrass, [0, 2.66, 1.39]);
  b.addBox([0.46, 0.042, 0.02], mats.crimsonGlow, [0, 2.66, 1.402]);

  b.buildInto(carStatic, 'CarStatic');

  // 7. Animated Sliding Door Leaves (DoorLeft @ x=-0.60, DoorRight @ x=+0.60, z=1.32)
  function buildDoorLeaf(side) {
    const isLeft = side < 0;
    const leaf = new THREE.Group();
    leaf.name = isLeft ? 'DoorLeft' : 'DoorRight';
    leaf.position.set(isLeft ? -0.60 : 0.60, 0, 1.32);

    const db = createBatchCollector();
    const innerEdge = isLeft ? 0.575 : -0.575;
    const outerEdge = isLeft ? -0.565 : 0.565;

    // Lower armored kick plate (y = 0.01..0.68, w = 1.196)
    db.addBox([1.196, 0.67, 0.072], mats.trimSteel, [0, 0.345, 0]);
    db.addBox([0.96, 0.48, 0.084], mats.gunmetal, [0, 0.345, 0]);
    db.addBox([0.98, 0.026, 0.086], mats.royalBrass, [0, 0.655, 0]);

    // Upper header stile (y = 2.24..2.48)
    db.addBox([1.196, 0.24, 0.072], mats.trimSteel, [0, 2.36, 0]);
    db.addBox([0.96, 0.12, 0.082], mats.gunmetal, [0, 2.37, 0]);

    // Outer stile + razor-slim inner meeting stile so center seam stays subtle
    db.addBox([0.125, 1.56, 0.072], mats.trimSteel, [outerEdge * 0.94, 1.46, 0]);
    db.addBox([0.024, 1.56, 0.070], mats.gunmetal, [isLeft ? 0.586 : -0.586, 1.46, 0]);

    // Chamfered gothic corner gussets inside the upper window corners
    const gxIn = isLeft ? 0.45 : -0.45;
    const gxOut = isLeft ? -0.39 : 0.39;
    db.addBoxBeam([gxIn, 2.25, 0], [isLeft ? 0.56 : -0.56, 2.08, 0], 0.030, 0.072, mats.royalBrass);
    db.addBoxBeam([gxOut, 2.25, 0], [isLeft ? -0.50 : 0.50, 2.08, 0], 0.030, 0.072, mats.royalBrass);

    // Delicate 6mm crimson laser hairline along the center meeting seam
    db.addBox([0.006, 2.40, 0.078], mats.crimsonGlow, [isLeft ? 0.594 : -0.594, 1.24, 0]);

    // Wide clear ArmoredGlass observation pane (1.03m x 1.56m)
    db.addBox([1.03, 1.56, 0.022], mats.armoredGlass, [isLeft ? 0.055 : -0.055, 1.46, 0]);

    db.buildInto(leaf, leaf.name);
    root.add(leaf);
    return leaf;
  }

  buildDoorLeaf(-1);
  buildDoorLeaf(1);

  // 8. Embedded glTF Animation Clips (`doors_open`, `doors_cycle`)
  function sampleCubicOutTracks(name, duration, fnLeft, fnRight) {
    const fps = 30;
    const count = Math.round(duration * fps);
    const times = [];
    const valsL = [];
    const valsR = [];
    for (let i = 0; i <= count; i++) {
      const t = (i / count) * duration;
      times.push(t);
      const [lx, ly, lz] = fnLeft(t / duration);
      const [rx, ry, rz] = fnRight(t / duration);
      valsL.push(lx, ly, lz);
      valsR.push(rx, ry, rz);
    }
    return new THREE.AnimationClip(name, duration, [
      new THREE.VectorKeyframeTrack('DoorLeft.position', times, valsL),
      new THREE.VectorKeyframeTrack('DoorRight.position', times, valsR),
    ]);
  }

  const easeOutCubic = (u) => 1 - Math.pow(1 - Math.max(0, Math.min(1, u)), 3);
  const openClip = sampleCubicOutTracks(
    'doors_open',
    0.65,
    (u) => [THREE.MathUtils.lerp(-0.60, -1.95, easeOutCubic(u)), 0, 1.32],
    (u) => [THREE.MathUtils.lerp(0.60, 1.95, easeOutCubic(u)), 0, 1.32]
  );

  const cycleClip = sampleCubicOutTracks(
    'doors_cycle',
    3.20,
    (u) => {
      const t = u * 3.20;
      if (t < 0.80) return [-0.60, 0, 1.32];
      if (t < 1.45) return [THREE.MathUtils.lerp(-0.60, -1.95, easeOutCubic((t - 0.80) / 0.65)), 0, 1.32];
      if (t < 2.55) return [-1.95, 0, 1.32];
      return [THREE.MathUtils.lerp(-1.95, -0.60, easeOutCubic((t - 2.55) / 0.65)), 0, 1.32];
    },
    (u) => {
      const t = u * 3.20;
      if (t < 0.80) return [0.60, 0, 1.32];
      if (t < 1.45) return [THREE.MathUtils.lerp(0.60, 1.95, easeOutCubic((t - 0.80) / 0.65)), 0, 1.32];
      if (t < 2.55) return [1.95, 0, 1.32];
      return [THREE.MathUtils.lerp(1.95, 0.60, easeOutCubic((t - 2.55) / 0.65)), 0, 1.32];
    }
  );

  return { scene: root, animations: [openClip, cycleClip] };
}

// ---------------------------------------------------------------------------
// Asset 2: Seamless 4.2m Shaft Bay (strictly behind z = 1.05 so open doors clear it!)
// ---------------------------------------------------------------------------
function buildShaftBayScene(mats) {
  const root = new THREE.Group();
  root.name = 'ShaftBay';
  const b = createBatchCollector();

  const BAY_H = 4.20;
  const HALF_H = BAY_H * 0.5;

  // Side vertical columns & horizontal cross-girders (kept at z <= 1.00 to give >= 0.28m clearance behind open doors at z=1.32)
  for (const side of [-1, 1]) {
    const colX = side * 2.16;
    // Vertical steel uprights (rear & mid)
    b.addBox([0.22, BAY_H, 0.22], mats.gunmetal, [colX, 0, -2.10]);
    b.addBox([0.20, BAY_H, 0.20], mats.gunmetal, [colX, 0, 0.85]);
    // Horizontal side beam at bay midpoint
    b.addBox([0.28, 0.30, 3.16], mats.trimSteel, [colX, 0, -0.62]);
    // Diagonal steel X-bracing spanning -HALF_H..+HALF_H between rear & front uprights
    b.addBoxBeam([colX, -HALF_H, -2.06], [colX, HALF_H, 0.82], 0.08, 0.08, mats.gunmetal);
    b.addBoxBeam([colX, HALF_H, -2.06], [colX, -HALF_H, 0.82], 0.08, 0.08, mats.gunmetal);
    // Riveted brass gusset plates at girder junctions
    b.addBox([0.32, 0.24, 0.32], mats.royalBrass, [colX, 0, -2.06]);
    b.addBox([0.32, 0.24, 0.32], mats.royalBrass, [colX, 0, 0.82]);

    // Continuous vertical T-guide rail (x = +-1.64, z = -0.25)
    b.addBox([0.08, BAY_H, 0.16], mats.trimSteel, [side * 1.66, 0, -0.25]);
    b.addBox([0.10, BAY_H, 0.055], mats.royalBrass, [side * 1.59, 0, -0.25]);
    b.addBox([0.46, 0.10, 0.22], mats.gunmetal, [side * 1.90, 0, -0.25]);

    // 2 taut vertical hoist cables spanning exact 4.20m
    for (const cz of [-0.55, 0.05]) {
      b.addCyl(0.016, 0.016, BAY_H, 8, mats.trimSteel, [side * 1.48, 0, cz]);
    }

    // Flanking recessed crimson/brass elevation marker beacons (at z = 0.72, clear of doors at z = 1.32)
    b.addBox([0.14, 0.42, 0.44], mats.gunmetal, [side * 1.90, 0.0, 0.68]);
    b.addBox([0.05, 0.26, 0.32], mats.crimsonGlow, [side * 1.83, 0.0, 0.68]);
    b.addBox([0.07, 0.035, 0.36], mats.royalBrass, [side * 1.84, 0.16, 0.68]);
    b.addBox([0.07, 0.035, 0.36], mats.royalBrass, [side * 1.84, -0.16, 0.68]);
  }

  // Back shaft structural girder & vertical ribs + dual crimson Helion conduits (z = -2.18)
  b.addBox([4.54, 0.34, 0.36], mats.gunmetal, [0, 0, -2.16]);
  b.addBox([4.30, 0.08, 0.08], mats.trimSteel, [0, 0.16, -1.96]);
  b.addBox([4.30, 0.08, 0.08], mats.trimSteel, [0, -0.16, -1.96]);
  for (const bx of [-0.95, 0.95]) {
    b.addCyl(0.042, 0.042, BAY_H, 10, mats.crimsonGlow, [bx, 0, -2.12]);
    for (const cy of [-1.2, 0.0, 1.2]) {
      b.addBox([0.18, 0.08, 0.14], mats.royalBrass, [bx, cy, -2.12]);
    }
  }
  b.addBox([0.22, BAY_H, 0.18], mats.gunmetal, [0, 0, -2.20]);

  b.buildInto(root, 'ShaftBay');
  return { scene: root, animations: [] };
}

// ---------------------------------------------------------------------------
// Export & Inspection
// ---------------------------------------------------------------------------
function measureAndValidate(scene, animations) {
  scene.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(scene);
  let tris = 0;
  let meshes = 0;
  const matNames = new Set();
  let hasNaN = false;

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

  if (hasNaN) throw new Error(`NaN vertices detected in ${scene.name}`);
  return {
    name: scene.name,
    meshes,
    tris: Math.round(tris),
    materials: [...matNames],
    bboxMin: box.min.toArray().map((n) => Number(n.toFixed(3))),
    bboxMax: box.max.toArray().map((n) => Number(n.toFixed(3))),
    clips: animations.map((c) => `${c.name} (${c.duration}s)`),
  };
}

async function exportAsset(outPath, { scene, animations }) {
  const stats = measureAndValidate(scene, animations);
  const exporter = new GLTFExporter();
  const glb = await exporter.parseAsync(scene, {
    binary: true,
    onlyVisible: true,
    animations,
  });
  await fs.mkdir(path.dirname(outPath), { recursive: true });
  await fs.writeFile(outPath, Buffer.from(glb));
  console.log(`EXPORTED ${path.basename(outPath)} (${(glb.byteLength / 1024).toFixed(1)} KB):`, stats);
}

const mats = buildSanctumMaterials();
await exportAsset(CAR_GLB, buildElevatorCarScene(mats));
await exportAsset(BAY_GLB, buildShaftBayScene(mats));
