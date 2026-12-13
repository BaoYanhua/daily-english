import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import type { DatabaseSync } from "node:sqlite";
import { resolveAssetPath, streamFile } from "./media.ts";
import { mimeOf, joinInsideRoot } from "../shared/paths.ts";

export interface AppOptions {
  db: DatabaseSync;
  mediaRoot: string;
  /** 前端构建产物目录；为空则只提供 API */
  webDist?: string | null;
  /** 设置了就要求请求头 x-app-password 匹配（单用户最省事） */
  password?: string | null;
}

function sendJson(res: http.ServerResponse, status: number, body: unknown): void {
  const text = JSON.stringify(body);
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Content-Length": Buffer.byteLength(text),
    "Cache-Control": "no-store",
  });
  res.end(text);
}

function safeEq(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

function serveStatic(
  req: http.IncomingMessage,
  res: http.ServerResponse,
  dist: string,
  pathname: string
): void {
  let rel = pathname === "/" ? "index.html" : pathname.replace(/^\/+/, "");

  const tryFile = (r: string): string | null => {
    try {
      const abs = joinInsideRoot(dist, r);
      return fs.statSync(abs).isFile() ? abs : null;
    } catch {
      return null;
    }
  };

  const abs = tryFile(rel) ?? tryFile("index.html"); // SPA 回退
  if (!abs) {
    res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
    res.end("not found");
    return;
  }
  streamFile(req, res, abs, mimeOf(abs));
}

export function createApp(opts: AppOptions): http.Server {
  const { db, mediaRoot, webDist, password } = opts;

  return http.createServer((req, res) => {
    try {
      const url = new URL(req.url ?? "/", "http://localhost");
      const p = url.pathname;
      const method = req.method ?? "GET";

      if (password) {
        const given = String(req.headers["x-app-password"] ?? "");
        if (!safeEq(given, password)) return sendJson(res, 401, { error: "unauthorized" });
      }

      if (p === "/api/health") {
        return sendJson(res, 200, { ok: true, time: new Date().toISOString() });
      }

      if (p === "/api/series" && method === "GET") {
        const rows = db
          .prepare(
            `SELECT s.*, (SELECT COUNT(*) FROM items i WHERE i.series_id = s.id) AS item_count
             FROM series s ORDER BY s.name`
          )
          .all();
        return sendJson(res, 200, rows);
      }

      if (p === "/api/items" && method === "GET") {
        const where: string[] = [];
        const params: Array<string | number> = [];

        const series = url.searchParams.get("series");
        const level = url.searchParams.get("level");
        const kind = url.searchParams.get("kind");
        const q = url.searchParams.get("q");

        if (series) { where.push("i.series_id = ?"); params.push(series); }
        if (level) { where.push("i.level = ?"); params.push(level); }
        if (kind) { where.push("i.kind = ?"); params.push(kind); }
        if (q) { where.push("i.title LIKE ?"); params.push("%" + q + "%"); }

        const limit = Math.min(Math.max(Number(url.searchParams.get("limit") ?? 50), 1), 500);
        const offset = Math.max(Number(url.searchParams.get("offset") ?? 0), 0);

        const sql =
          `SELECT i.*, (SELECT COUNT(*) FROM assets a WHERE a.item_id = i.id) AS asset_count
           FROM items i
           ${where.length ? "WHERE " + where.join(" AND ") : ""}
           ORDER BY COALESCE(i.level,''), COALESCE(i.seq, 9999), i.title
           LIMIT ? OFFSET ?`;

        const rows = db.prepare(sql).all(...params, limit, offset);
        return sendJson(res, 200, rows);
      }

      const mItem = /^\/api\/items\/([^/]+)$/.exec(p);
      if (mItem && method === "GET") {
        const id = decodeURIComponent(mItem[1]);
        const item = db.prepare("SELECT * FROM items WHERE id = ?").get(id);
        if (!item) return sendJson(res, 404, { error: "item not found" });

        const assets = db
          .prepare("SELECT id, item_id, rel_path, mime, size_bytes, role, duration_s FROM assets WHERE item_id = ? ORDER BY role")
          .all(id);

        const childId = url.searchParams.get("childId");
        const progress = childId
          ? db.prepare("SELECT * FROM progress WHERE child_id = ? AND item_id = ?").get(childId, id) ?? null
          : null;

        return sendJson(res, 200, { item, assets, progress });
      }

      const mMedia = /^\/media\/([^/]+)$/.exec(p);
      if (mMedia && (method === "GET" || method === "HEAD")) {
        const assetId = decodeURIComponent(mMedia[1]);
        const row = db.prepare("SELECT rel_path, mime FROM assets WHERE id = ?").get(assetId) as
          | { rel_path: string; mime: string }
          | undefined;
        if (!row) return sendJson(res, 404, { error: "asset not found" });

        const abs = resolveAssetPath(mediaRoot, row.rel_path);
        if (!abs) return sendJson(res, 404, { error: "asset unavailable" });

        return streamFile(req, res, abs, row.mime || mimeOf(abs));
      }

      if (p.startsWith("/api/")) return sendJson(res, 404, { error: "not found" });

      if (webDist) return serveStatic(req, res, webDist, p);

      res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
      res.end("not found");
    } catch (e) {
      if (!res.headersSent) sendJson(res, 500, { error: (e as Error).message });
      else res.destroy();
    }
  });
}
