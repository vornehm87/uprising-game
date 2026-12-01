import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, "..", "..");
const DESIGNER_DIR = __dirname;
const LEVELS_DIR = path.join(REPO_ROOT, "src", "levels");
const LAYOUTS_DIR = path.join(LEVELS_DIR, "layouts");
const ACTIVE_STAGE_FILE = path.join(LAYOUTS_DIR, "active_stage.json");

const HOST = "127.0.0.1";
const PORT = Number(process.env.PORT || 4173);
const NAME_REGEX = /^[a-zA-Z0-9_-]+$/;

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".mjs": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".glb": "model/gltf-binary",
  ".gltf": "model/gltf+json",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".svg": "image/svg+xml",
  ".wasm": "application/wasm",
  ".bin": "application/octet-stream",
};

function ensureLayoutsDir() {
  if (!fs.existsSync(LAYOUTS_DIR)) {
    fs.mkdirSync(LAYOUTS_DIR, { recursive: true });
  }
}

function sendJson(res, statusCode, payload) {
  const body = JSON.stringify(payload, null, 2);
  res.writeHead(statusCode, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
  });
  res.end(body);
}

function sendError(res, statusCode, message) {
  sendJson(res, statusCode, { error: message });
}

function readRequestBody(req, maxBytes = 10 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    req.on("data", (chunk) => {
      total += chunk.length;
      if (total > maxBytes) {
        reject(new Error("Request body too large"));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    req.on("error", reject);
  });
}

function toTitleLabel(stem, kit) {
  const prefix = `${kit}_`;
  const trimmed = stem.startsWith(prefix) ? stem.slice(prefix.length) : stem;
  return trimmed
    .split("_")
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

function scanAssets() {
  const assets = [];
  if (!fs.existsSync(LEVELS_DIR)) {
    return assets;
  }

  const levelEntries = fs.readdirSync(LEVELS_DIR, { withFileTypes: true });
  for (const entry of levelEntries) {
    if (!entry.isDirectory()) continue;
    const kit = entry.name;
    const assetsDir = path.join(LEVELS_DIR, kit, "assets");
    if (!fs.existsSync(assetsDir)) continue;

    const stack = [assetsDir];
    while (stack.length > 0) {
      const current = stack.pop();
      const items = fs.readdirSync(current, { withFileTypes: true });
      for (const item of items) {
        const fullPath = path.join(current, item.name);
        if (item.isDirectory()) {
          stack.push(fullPath);
        } else if (item.isFile() && item.name.toLowerCase().endsWith(".glb")) {
          const relFromRepo = path.relative(REPO_ROOT, fullPath).split(path.sep).join("/");
          const stem = path.basename(item.name, path.extname(item.name));
          assets.push({
            id: `${kit}/${stem}`,
            kit,
            label: toTitleLabel(stem, kit),
            resPath: `res://${relFromRepo}`,
            url: `/${relFromRepo}`,
          });
        }
      }
    }
  }

  assets.sort((a, b) => {
    const kitCmp = a.kit.localeCompare(b.kit);
    return kitCmp !== 0 ? kitCmp : a.label.localeCompare(b.label);
  });
  return assets;
}

function listLayouts() {
  ensureLayoutsDir();
  return fs
    .readdirSync(LAYOUTS_DIR, { withFileTypes: true })
    .filter(
      (d) =>
        d.isFile() &&
        d.name.toLowerCase().endsWith(".json") &&
        d.name !== "active_stage.json"
    )
    .map((d) => {
      const name = path.basename(d.name, ".json");
      const fullPath = path.join(LAYOUTS_DIR, d.name);
      const stat = fs.statSync(fullPath);
      return {
        name,
        resPath: `res://src/levels/layouts/${d.name}`,
        updatedAt: stat.mtime.toISOString(),
        size: stat.size,
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name));
}

function resolveSafeRepoFile(urlPathname) {
  let decoded;
  try {
    decoded = decodeURIComponent(urlPathname);
  } catch {
    return null;
  }

  if (decoded === "/" || decoded === "") {
    return path.join(DESIGNER_DIR, "index.html");
  }

  const normalized = path.posix.normalize(decoded);
  if (normalized.includes("..")) {
    return null;
  }

  const rel = normalized.replace(/^\/+/, "");
  const resolved = path.resolve(REPO_ROOT, rel);
  if (resolved !== REPO_ROOT && !resolved.startsWith(REPO_ROOT + path.sep)) {
    return null;
  }
  return resolved;
}

function serveStaticFile(res, filePath) {
  if (!filePath || !fs.existsSync(filePath)) {
    sendError(res, 404, "File not found");
    return;
  }
  const stat = fs.statSync(filePath);
  if (!stat.isFile()) {
    sendError(res, 403, "Forbidden");
    return;
  }

  const ext = path.extname(filePath).toLowerCase();
  const contentType = MIME_TYPES[ext] || "application/octet-stream";
  res.writeHead(200, {
    "Content-Type": contentType,
    "Content-Length": stat.size,
    "Cache-Control": ext === ".glb" ? "public, max-age=60" : "no-store",
  });
  fs.createReadStream(filePath).pipe(res);
}

const server = http.createServer(async (req, res) => {
  try {
    const reqUrl = new URL(req.url || "/", `http://${HOST}:${PORT}`);
    const pathname = reqUrl.pathname;

    if (req.method === "GET" && pathname === "/api/assets") {
      sendJson(res, 200, { assets: scanAssets() });
      return;
    }

    if (req.method === "GET" && pathname === "/api/layouts") {
      sendJson(res, 200, { layouts: listLayouts() });
      return;
    }

    if (req.method === "GET" && pathname === "/api/active-stage") {
      ensureLayoutsDir();
      if (!fs.existsSync(ACTIVE_STAGE_FILE)) {
        sendJson(res, 200, { version: 1, missions: {} });
        return;
      }
      const raw = fs.readFileSync(ACTIVE_STAGE_FILE, "utf8");
      sendJson(res, 200, JSON.parse(raw));
      return;
    }

    if (req.method === "POST" && pathname === "/api/apply-stage") {
      const rawBody = await readRequestBody(req);
      let payload;
      try {
        payload = JSON.parse(rawBody);
      } catch {
        sendError(res, 400, "Invalid JSON payload");
        return;
      }

      const mission = String(payload?.mission || "chapter_01_river_road").trim();
      const layoutName = String(payload?.layoutName || "").trim();
      if (!NAME_REGEX.test(mission) || !NAME_REGEX.test(layoutName)) {
        sendError(res, 400, "Invalid mission or layout name. Use only letters, numbers, '_' or '-'.");
        return;
      }

      ensureLayoutsDir();
      const targetFile = path.join(LAYOUTS_DIR, `${layoutName}.json`);
      let layoutData = payload?.layout;
      if (layoutData !== undefined && layoutData !== null) {
        if (!layoutData || layoutData.version !== 1) {
          sendError(res, 400, "Layout JSON must have version === 1");
          return;
        }
        layoutData.name = layoutName;
        fs.writeFileSync(targetFile, JSON.stringify(layoutData, null, 2) + "\n", "utf8");
      } else {
        if (!fs.existsSync(targetFile)) {
          sendError(res, 404, `Layout '${layoutName}' not found`);
          return;
        }
        layoutData = JSON.parse(fs.readFileSync(targetFile, "utf8"));
      }

      const zOffset =
        layoutName === "chapter_01_river_road" || Number(layoutData?.arena?.depth || 0) >= 150
          ? -87.0
          : 0.0;

      let manifest = { version: 1, missions: {} };
      if (fs.existsSync(ACTIVE_STAGE_FILE)) {
        try {
          const parsedManifest = JSON.parse(fs.readFileSync(ACTIVE_STAGE_FILE, "utf8"));
          if (parsedManifest && typeof parsedManifest === "object") {
            manifest = {
              version: 1,
              missions:
                parsedManifest.missions && typeof parsedManifest.missions === "object"
                  ? parsedManifest.missions
                  : {},
            };
          }
        } catch {
          manifest = { version: 1, missions: {} };
        }
      }

      const layoutPath = `res://src/levels/layouts/${layoutName}.json`;
      manifest.missions[mission] = {
        layoutName,
        layoutPath,
        zOffset,
        updatedAt: new Date().toISOString(),
      };
      fs.writeFileSync(ACTIVE_STAGE_FILE, JSON.stringify(manifest, null, 2) + "\n", "utf8");

      sendJson(res, 200, {
        ok: true,
        mission,
        layoutName,
        layoutPath,
        zOffset,
      });
      return;
    }

    if (pathname.startsWith("/api/layouts/")) {
      const name = pathname.slice("/api/layouts/".length);
      if (!NAME_REGEX.test(name)) {
        sendError(res, 400, "Invalid layout name. Use only letters, numbers, '_' or '-'.");
        return;
      }

      ensureLayoutsDir();
      const targetFile = path.join(LAYOUTS_DIR, `${name}.json`);

      if (req.method === "GET") {
        if (!fs.existsSync(targetFile)) {
          sendError(res, 404, `Layout '${name}' not found`);
          return;
        }
        const raw = fs.readFileSync(targetFile, "utf8");
        const parsed = JSON.parse(raw);
        sendJson(res, 200, parsed);
        return;
      }

      if (req.method === "POST") {
        const rawBody = await readRequestBody(req);
        let parsed;
        try {
          parsed = JSON.parse(rawBody);
        } catch {
          sendError(res, 400, "Invalid JSON payload");
          return;
        }
        if (!parsed || parsed.version !== 1) {
          sendError(res, 400, "Layout JSON must have version === 1");
          return;
        }
        parsed.name = name;
        fs.writeFileSync(targetFile, JSON.stringify(parsed, null, 2) + "\n", "utf8");
        sendJson(res, 200, {
          ok: true,
          name,
          resPath: `res://src/levels/layouts/${name}.json`,
        });
        return;
      }

      if (req.method === "DELETE") {
        if (!fs.existsSync(targetFile)) {
          sendError(res, 404, `Layout '${name}' not found`);
          return;
        }
        fs.unlinkSync(targetFile);
        sendJson(res, 200, { ok: true, deleted: name });
        return;
      }

      sendError(res, 405, "Method not allowed");
      return;
    }

    if (req.method !== "GET" && req.method !== "HEAD") {
      sendError(res, 405, "Method not allowed");
      return;
    }

    const filePath = resolveSafeRepoFile(pathname);
    serveStaticFile(res, filePath);
  } catch (err) {
    console.error("[stage-designer] Server error:", err);
    sendError(res, 500, err.message || "Internal server error");
  }
});

server.listen(PORT, HOST, () => {
  ensureLayoutsDir();
  console.log(`Uprising Stage Designer running at http://${HOST}:${PORT}`);
  console.log(`Serving repo root: ${REPO_ROOT}`);
  console.log(`Layouts directory: ${LAYOUTS_DIR}`);
});
