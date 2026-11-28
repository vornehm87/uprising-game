import * as http from 'node:http';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(process.cwd());
const EXPORT_SCRIPT = path.resolve(__dirname, './export-glb.mjs');
const THREE_BROWSER_ENTRY = path.join(__dirname, 'node_modules', 'three', 'build', 'three.module.js');
const PORT = Number(process.argv[2] || process.env.PORT || 8765);

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.glb': 'model/gltf-binary',
  '.gltf': 'model/gltf+json',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
};

function resolveInsideRoot(relOrUrlPath) {
  const cleaned = String(relOrUrlPath || '').replace(/^\/+/, '');
  const resolved = path.resolve(ROOT, cleaned);
  const rel = path.relative(ROOT, resolved);
  if (rel.startsWith('..') || path.isAbsolute(rel)) {
    throw new Error(`Path escapes workspace root: ${relOrUrlPath}`);
  }
  return resolved;
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    req.on('data', (chunk) => {
      total += chunk.length;
      if (total > 20 * 1024 * 1024) {
        reject(new Error('Request body too large'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      try {
        const raw = Buffer.concat(chunks).toString('utf8');
        resolve(raw ? JSON.parse(raw) : {});
      } catch (err) {
        reject(err);
      }
    });
    req.on('error', reject);
  });
}

function sendJson(res, status, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  res.end(body);
}

const server = http.createServer(async (req, res) => {
  try {
    const urlPath = decodeURIComponent((req.url || '/').split('?')[0]);

    if (req.method === 'POST' && urlPath === '/api/save-anims') {
      const body = await readJsonBody(req);
      if (!body.animsPath || !body.data) {
        return sendJson(res, 400, { ok: false, error: 'Missing animsPath or data' });
      }
      const target = resolveInsideRoot(body.animsPath);
      if (!target.endsWith('.anims.json')) {
        return sendJson(res, 400, { ok: false, error: 'animsPath must end with .anims.json' });
      }
      const serialized = JSON.stringify(body.data, null, 2) + '\n';
      fs.mkdirSync(path.dirname(target), { recursive: true });
      fs.writeFileSync(target, serialized, 'utf8');
      return sendJson(res, 200, {
        ok: true,
        path: path.relative(ROOT, target).replace(/\\/g, '/'),
        bytes: Buffer.byteLength(serialized, 'utf8'),
      });
    }

    if (req.method === 'POST' && urlPath === '/api/rebuild-glb') {
      const body = await readJsonBody(req);
      if (!body.builderPath || !body.outPath) {
        return sendJson(res, 400, { ok: false, error: 'Missing builderPath or outPath' });
      }
      const absBuilder = resolveInsideRoot(body.builderPath);
      const absOut = resolveInsideRoot(body.outPath);
      if (!absBuilder.endsWith('.mjs') || !absOut.endsWith('.glb')) {
        return sendJson(res, 400, { ok: false, error: 'Expected .mjs builderPath and .glb outPath' });
      }
      try {
        const output = execFileSync(process.execPath, [EXPORT_SCRIPT, absBuilder, absOut], {
          cwd: ROOT,
          encoding: 'utf8',
          timeout: 30000,
        });
        return sendJson(res, 200, { ok: true, output });
      } catch (err) {
        return sendJson(res, 500, {
          ok: false,
          error: err.message,
          stderr: err.stderr || '',
          stdout: err.stdout || '',
        });
      }
    }

    // Static file serving
    const rel = urlPath === '/' ? 'index.html' : urlPath;
    const filePath = resolveInsideRoot(rel);
    if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
      res.writeHead(404, { 'Cache-Control': 'no-store' });
      res.end('404 Not Found');
      return;
    }
    const ext = path.extname(filePath).toLowerCase();
    res.writeHead(200, {
      'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
      'Cache-Control': 'no-store',
    });
    fs.createReadStream(filePath).pipe(res);
  } catch (err) {
    sendJson(res, 500, { ok: false, error: err.message || String(err) });
  }
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`Preview & Keyframe Save Server ready at http://127.0.0.1:${PORT} (root: ${ROOT})`);
  if (!fs.existsSync(THREE_BROWSER_ENTRY)) {
    console.error(
      'Three.js is not installed for the browser preview. Run pnpm --dir .agents/skills/uprising-character-3d/scripts install from the project root.'
    );
  }
});
