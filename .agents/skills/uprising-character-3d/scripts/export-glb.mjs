import * as fs from 'node:fs';
import * as path from 'node:path';
import * as zlib from 'node:zlib';
import { pathToFileURL } from 'node:url';
import * as THREE from 'three';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';

// ---------------------------------------------------------------------------
// Minimal Headless Node.js Polyfills for GLTFExporter (FileReader + PNG Canvas)
// ---------------------------------------------------------------------------
if (typeof globalThis.FileReader === 'undefined') {
  globalThis.FileReader = class FileReader {
    readAsArrayBuffer(blob) {
      blob.arrayBuffer().then((buf) => {
        this.result = buf;
        if (typeof this.onloadend === 'function') this.onloadend();
      });
    }
    readAsDataURL(blob) {
      blob.arrayBuffer().then((buf) => {
        const b64 = Buffer.from(buf).toString('base64');
        this.result = `data:${blob.type || 'application/octet-stream'};base64,${b64}`;
        if (typeof this.onloadend === 'function') this.onloadend();
      });
    }
  };
}

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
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
    raw[dstOffset] = 0; // filter type 0
    const srcOffset = srcY * stride;
    for (let i = 0; i < stride; i++) {
      raw[dstOffset + 1 + i] = rgba[srcOffset + i];
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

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

if (typeof globalThis.document === 'undefined') {
  globalThis.document = {
    createElement(tag) {
      if (tag !== 'canvas') {
        throw new Error(`Headless polyfill only supports canvas, got ${tag}`);
      }
      const canvas = {
        width: 1,
        height: 1,
        _imageData: null,
        _flipY: false,
        getContext() {
          return {
            translate() {},
            scale(_sx, sy) {
              if (sy < 0) canvas._flipY = !canvas._flipY;
            },
            putImageData(imgData) {
              canvas._imageData = imgData;
            },
            drawImage() {
              throw new Error('Use THREE.DataTexture in headless Node.js instead of HTMLImageElement/Canvas.');
            },
          };
        },
        toBlob(cb, mimeType = 'image/png') {
          if (!canvas._imageData) {
            cb(new Blob([new Uint8Array(0)], { type: mimeType }));
            return;
          }
          const png = encodeRGBAtoPNG(
            canvas._imageData.data,
            canvas._imageData.width,
            canvas._imageData.height,
            canvas._flipY
          );
          cb(new Blob([png], { type: mimeType }));
        },
      };
      return canvas;
    },
  };
}

// ---------------------------------------------------------------------------
// Godot 4.7 Contract Validator
// ---------------------------------------------------------------------------
const TIER_LIMITS = {
  hero: { maxTris: 18000, maxMaterials: 3, maxBones: 60 },
  enemy: { maxTris: 9000, maxMaterials: 2, maxBones: 55 },
  drone: { maxTris: 3000, maxMaterials: 1, maxBones: 20 },
};

function validateCharacter(scene, animations, meta = {}) {
  const errors = [];
  const warnings = [];
  const tier = meta.tier || 'hero';
  const limits = TIER_LIMITS[tier] || TIER_LIMITS.hero;

  scene.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(scene);
  const size = new THREE.Vector3();
  box.getSize(size);

  let triCount = 0;
  let meshCount = 0;
  const materials = new Set();
  const boneNames = new Set();
  let maxBoneCount = 0;
  let badWeightVerts = 0;
  let zeroWeightVerts = 0;

  scene.traverse((obj) => {
    if (!obj.isMesh) return;
    meshCount++;
    const geo = obj.geometry;
    if (geo.index) {
      triCount += geo.index.count / 3;
    } else if (geo.attributes.position) {
      triCount += geo.attributes.position.count / 3;
    }

    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
    for (const m of mats) if (m) materials.add(m);

    if (obj.isSkinnedMesh && obj.skeleton) {
      maxBoneCount = Math.max(maxBoneCount, obj.skeleton.bones.length);
      for (const b of obj.skeleton.bones) boneNames.add(b.name);

      const sw = geo.attributes.skinWeight;
      if (!sw) {
        errors.push(`SkinnedMesh "${obj.name}" is missing skinWeight attribute.`);
      } else {
        for (let i = 0; i < sw.count; i++) {
          const sum = sw.getX(i) + sw.getY(i) + sw.getZ(i) + sw.getW(i);
          if (sum < 1e-4) zeroWeightVerts++;
          else if (Math.abs(sum - 1.0) > 0.01) badWeightVerts++;
        }
      }
    }
  });

  if (meshCount === 0) errors.push('Scene contains 0 meshes.');
  if (triCount > limits.maxTris) {
    errors.push(`Triangle count ${triCount} exceeds ${tier} budget (${limits.maxTris}).`);
  }
  if (materials.size > limits.maxMaterials) {
    warnings.push(`Material count ${materials.size} exceeds recommended ${tier} limit (${limits.maxMaterials} draw calls).`);
  }
  if (maxBoneCount > limits.maxBones) {
    errors.push(`Bone count ${maxBoneCount} exceeds ${tier} limit (${limits.maxBones}).`);
  }
  if (zeroWeightVerts > 0) errors.push(`${zeroWeightVerts} vertices have zero skin weights.`);
  if (badWeightVerts > 0) errors.push(`${badWeightVerts} vertices have unnormalized skin weights (sum != 1.0).`);

  if (Math.abs(box.min.y) > 0.03) {
    warnings.push(`Feet min.y is ${box.min.y.toFixed(3)}m (expected 0.00m).`);
  }
  const expectedH = meta.expectedHeight ?? 1.8;
  if (Math.abs(size.y - expectedH) > 0.12) {
    warnings.push(`Character height is ${size.y.toFixed(3)}m (expected ~${expectedH.toFixed(2)}m).`);
  }

  const clipNames = new Set((animations || []).map((c) => c.name));
  if (!clipNames.has('idle')) warnings.push('Missing recommended animation clip: "idle".');
  if (!clipNames.has('run')) warnings.push('Missing recommended animation clip: "run".');

  for (const clip of animations || []) {
    if (clip.name === 'idle' || clip.name === 'run') {
      const hipPosTrack = clip.tracks.find((t) => t.name === 'Hips.position');
      if (hipPosTrack) {
        const hipsBone = scene.getObjectByName('Hips');
        const parentMat = hipsBone && hipsBone.parent ? hipsBone.parent.matrixWorld : new THREE.Matrix4();
        const v = new THREE.Vector3();
        const vals = hipPosTrack.values;
        v.set(vals[0], vals[1], vals[2]).applyMatrix4(parentMat);
        const x0 = v.x;
        const z0 = v.z;
        for (let i = 0; i < vals.length; i += 3) {
          v.set(vals[i], vals[i + 1], vals[i + 2]).applyMatrix4(parentMat);
          if (Math.abs(v.x - x0) > 0.05 || Math.abs(v.z - z0) > 0.05) {
            warnings.push(`Clip "${clip.name}" has Hips XZ drift (Godot CharacterBody3D expects in-place locomotion).`);
            break;
          }
        }
      }
    }
  }

  return {
    ok: errors.length === 0,
    errors,
    warnings,
    stats: {
      tier,
      meshCount,
      triCount: Math.round(triCount),
      materials: materials.size,
      bones: maxBoneCount,
      height: Number(size.y.toFixed(3)),
      minY: Number(box.min.y.toFixed(3)),
      clips: [...clipNames],
    },
  };
}

// ---------------------------------------------------------------------------
// CLI Entrypoint
// ---------------------------------------------------------------------------
async function main() {
  const [, , builderArg, outArg] = process.argv;
  if (!builderArg || !outArg) {
    console.error('Usage: node export-glb.mjs <character-builder.mjs> <output.glb>');
    process.exit(1);
  }

  const builderPath = path.resolve(builderArg);
  const outPath = path.resolve(outArg);
  const mod = await import(pathToFileURL(builderPath).href);
  if (typeof mod.buildCharacter !== 'function') {
    throw new Error(`Module ${builderArg} must export function buildCharacter()`);
  }

  const { scene, animations = [] } = await mod.buildCharacter();
  const report = validateCharacter(scene, animations, mod.meta || {});

  console.log('=== Uprising Character GLB Validation ===');
  console.log(JSON.stringify(report.stats, null, 2));
  for (const w of report.warnings) console.warn(`[WARN] ${w}`);
  for (const e of report.errors) console.error(`[ERROR] ${e}`);

  if (!report.ok) {
    console.error('Export aborted due to validation errors.');
    process.exit(2);
  }

  scene.updateMatrixWorld(true);
  const exporter = new GLTFExporter();
  const glbBuffer = await exporter.parseAsync(scene, {
    binary: true,
    onlyVisible: true,
    animations,
  });

  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, Buffer.from(glbBuffer));
  console.log(`Exported clean GLB (${(glbBuffer.byteLength / 1024).toFixed(1)} KB): ${outPath}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
