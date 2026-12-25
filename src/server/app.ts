import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { createRequire } from "node:module";
import type { DatabaseSync } from "node:sqlite";
import { lanUrls } from "./network.ts";
import { rediscoverNas } from "./nasDiscovery.ts";

// qrcode 是 CJS 包 → 用 createRequire 引入（tsconfig 没开 esModuleInterop）
// 它只用来给设置页画「手机访问二维码」：没装（比如极简 Docker 镜像不装 node_modules）也能正常跑，只是不显示二维码
type QrCodeLib = { toDataURL(text: string, opts?: Record<string, unknown>): Promise<string> };
const require = createRequire(import.meta.url);
let QRCode: QrCodeLib | null = null;
try {
  QRCode = require("qrcode") as QrCodeLib;
} catch {
  QRCode = null;
}
import { resolveAssetPath, streamFile } from "./media.ts";
import { mimeOf, joinInsideRoot } from "../shared/paths.ts";
import { ensureChild, listChildren } from "./children.ts";
import { saveRecording, resolveRecording, listRecordings } from "./recordings.ts";
import { buildToday, setTaskDone, autoTick, dateKey, markStep, doneSteps } from "../shared/compute.ts";
import { SESSION_TO_TASK, isActiveTask, READ_STEPS, SPEAK_STEP_NEED } from "../shared/tasks.ts";
import { buildShelf } from "./shelf.ts";
import { buildWeek, buildCalendar } from "./stats.ts";
import { importV1 } from "./importV1.ts";
import { buildCoverage } from "./coverage.ts";
import { buildMaterials } from "./materials.ts";
import { buildLibrary, buildCollections } from "./library.ts";
import {
  buildShelfSummary,
  buildShelfBooksByLevel,
  nextBookAfter,
  buildDueBooks,
  buildUpcomingBooks,
} from "./shelfBrowser.ts";
import { buildMediaCollections, buildMediaItems, markResourceProgress } from "./mediaLibrary.ts";
import { listAnimTiers, listAnimSeries, getAnimSeries } from "./animation.ts";
import { buildRoadmap } from "./roadmap.ts";
import { readThumb, ensureThumb, thumbAtSec } from "./thumbs.ts";
import { buildRecommendations } from "./recommend.ts";
import { backupDatabase, listBackups } from "./backup.ts";
import { getCover } from "./covers.ts";
import { buildReadAlong } from "./readalong.ts";
import { WebDavClient } from "./webdav.ts";
import type { NasConfig } from "./webdav.ts";
import { PLACEMENT_ITEMS, scorePlacement, saveAssessment, latestAssessment, buildAbility, buildLevelPath } from "./placement.ts";
import { getGoals, setGoals, buildWeeklyReport } from "./report.ts";
import {
  buildShelfBooks,
  addBook,
  addBulkBooks,
  logRead,
  setMastered,
  removeBook,
  suggestBooks,
  setLastDifficulty,
} from "./books.ts";
import {
  buildCatalog,
  markCatalog,
  buildPhonics,
  toggleStage,
  setPhonicsWord,
  buildSight,
  setSightWord,
  phonicsStageOfWord,
  countPhonicsKnown,
  PHONICS_STAGE_NEED,
  updateChild,
} from "./learn.ts";
import {
  listRoots,
  addRoot,
  removeRoot,
  scanRoot,
  scanAllRoots,
  queryResources,
  resourceStats,
  resolveResourceFile,
} from "./resources.ts";

export interface AppOptions {
  db: DatabaseSync;
  mediaRoot: string;
  /** 运行时数据目录（SQLite / 录音 / 封面） */
  dataDir: string;
  /** 前端构建产物目录；为空则只提供 API */
  webDist?: string | null;
  /** 设置了就要求请求头 x-app-password 匹配 */
  password?: string | null;
  /** 极空间 WebDAV 配置（data/nas.json） */
  nas?: NasConfig | null;
  /** 服务端口（算手机/平板访问地址用） */
  port?: number;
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

function readJson(req: http.IncomingMessage, limit = 1_000_000): Promise<Record<string, unknown>> {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks: Buffer[] = [];
    req.on("data", (c: Buffer) => {
      size += c.length;
      if (size > limit) {
        reject(new Error("body too large"));
        req.destroy();
        return;
      }
      chunks.push(c);
    });
    req.on("end", () => {
      try {
        const text = Buffer.concat(chunks).toString("utf8");
        resolve(text ? (JSON.parse(text) as Record<string, unknown>) : {});
      } catch {
        reject(new Error("invalid json"));
      }
    });
    req.on("error", reject);
  });
}

function serveStatic(
  req: http.IncomingMessage,
  res: http.ServerResponse,
  dist: string,
  pathname: string
): void {
  const rel = pathname === "/" ? "index.html" : pathname.replace(/^\/+/, "");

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

/**
 * 把极空间上的文件流式转发给浏览器，支持 Range（视频可拖动）。
 * 放在顶层而不是 createApp 内部：多处路由要用，避免声明顺序问题。
 */
/** 把 NAS 上的文件流式转发给浏览器（支持 Range） */
async function pipeNasToRes(
  req: http.IncomingMessage,
  res: http.ServerResponse,
  cfg: NasConfig,
  remotePath: string,
  mime: string
): Promise<void> {
  const client = new WebDavClient(cfg);
  const upstream = await client.get(remotePath, String(req.headers.range ?? "") || undefined);
  const headers: Record<string, string> = {
    "Content-Type": mime,
    "Accept-Ranges": "bytes",
    "Cache-Control": "private, max-age=3600",
  };
  for (const h of ["content-length", "content-range", "last-modified", "etag"]) {
    const v = upstream.headers[h];
    if (v) headers[h] = String(v);
  }
  res.writeHead(upstream.statusCode ?? 200, headers);
  if (req.method === "HEAD") {
    upstream.resume();
    res.end();
    return;
  }
  upstream.pipe(res);
  upstream.on("error", () => res.destroy());
}

/** 读 NAS 失败是不是「地址连不上」这一类（NAS 换了 IP）→ 可以自动找回重试 */
function isNasConnectError(msg: string): boolean {
  return /TIMEOUT|ECONNREFUSED|EHOSTUNREACH|ENETUNREACH|ECONNRESET|ETIMEDOUT|EADDRNOTAVAIL|EPIPE/i.test(msg);
}

async function proxyFromNas(
  req: http.IncomingMessage,
  res: http.ServerResponse,
  cfg: NasConfig,
  remotePath: string,
  mime: string,
  dataDir = ""
): Promise<void> {
  try {
    await pipeNasToRes(req, res, cfg, remotePath, mime);
  } catch (e) {
    const msg = (e as Error).message || "";
    // NAS 的局域网 IP 变了（DHCP）→ 自动扫局域网找回，写回 nas.json 后再试一次
    if (dataDir && isNasConnectError(msg)) {
      const found = await rediscoverNas(cfg, dataDir);
      if (found) {
        try {
          await pipeNasToRes(req, res, cfg, remotePath, mime);
          return;
        } catch (e2) {
          if (!res.headersSent) return sendJson(res, 502, { error: "从极空间读取失败：" + (e2 as Error).message });
          res.destroy();
          return;
        }
      }
    }
    if (!res.headersSent) sendJson(res, 502, { error: "从极空间读取失败：" + msg });
    else res.destroy();
  }
}

/** 按条目里有哪些载体，决定这次学习该勾哪个任务 */
function taskForItem(db: DatabaseSync, itemId: string): "read" | "listen" | "video" {
  const row = db
    .prepare(
      `SELECT
         SUM(CASE WHEN mime LIKE 'video/%' THEN 1 ELSE 0 END) AS v,
         SUM(CASE WHEN mime LIKE 'audio/%' THEN 1 ELSE 0 END) AS a
       FROM assets WHERE item_id = ?`
    )
    .get(itemId) as { v: number; a: number } | undefined;
  if (row && Number(row.v) > 0) return "video";
  if (row && Number(row.a) > 0) return "listen";
  return "read";
}

/** 本周（最近 7 天）完成情况，给今日页显示周目标用 */
function buildWeekProgress(
  db: DatabaseSync,
  childId: string
): { days: number; minutes: number; strip: Array<{ date: string; done: boolean }> } {
  const rows = db
    .prepare(
      `SELECT date, MAX(done) AS done FROM day_tasks
        WHERE child_id = ? AND date >= date('now','localtime','-6 days')
        GROUP BY date`
    )
    .all(childId) as Array<{ date: string; done: number }>;

  const doneSet = new Set(rows.filter((r) => r.done === 1).map((r) => r.date));

  // 最近 7 天（含今天），给首页画一排打卡点
  const strip: Array<{ date: string; done: boolean }> = [];
  const now = new Date();
  for (let i = 6; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i);
    const key =
      d.getFullYear() +
      "-" +
      String(d.getMonth() + 1).padStart(2, "0") +
      "-" +
      String(d.getDate()).padStart(2, "0");
    strip.push({ date: key, done: doneSet.has(key) });
  }

  const minutes = Number(
    (db
      .prepare(
        `SELECT COALESCE(SUM(minutes),0) AS n FROM sessions
          WHERE child_id = ? AND started_at >= date('now','localtime','-6 days')`
      )
      .get(childId) as { n: number }).n
  );

  return { days: doneSet.size, minutes, strip };
}

export function createApp(opts: AppOptions): http.Server {
  const { db, mediaRoot, dataDir, webDist, password, nas, port } = opts;

  return http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url ?? "/", "http://localhost");
      const p = url.pathname;
      const method = req.method ?? "GET";

      if (password) {
        const given = String(req.headers["x-app-password"] ?? "");
        if (!safeEq(given, password)) return sendJson(res, 401, { error: "unauthorized" });
      }

      /* ---------------- 基础 ---------------- */

      if (p === "/api/health") {
        return sendJson(res, 200, { ok: true, time: new Date().toISOString() });
      }

      // 手机 / 平板访问入口：本机局域网地址 + 二维码
      if (p === "/api/network" && method === "GET") {
        const pnum = port ?? (Number((req.headers.host ?? "").split(":")[1]) || 8080);
        const urls = lanUrls(pnum);
        let qr: string | null = null;
        if (urls[0] && QRCode) {
          try {
            qr = await QRCode.toDataURL(urls[0], { width: 240, margin: 1, errorCorrectionLevel: "M" });
          } catch {
            qr = null;
          }
        }
        return sendJson(res, 200, { port: pnum, urls, qr });
      }

      if (p === "/api/bootstrap" && method === "GET") {
        const child = ensureChild(db, url.searchParams.get("childId"));
        const count = (sql: string, ...args: Array<string | number>): number =>
          Number((db.prepare(sql).get(...args) as { n: number }).n);

        return sendJson(res, 200, {
          child,
          children: listChildren(db),
          counts: {
            series: count("SELECT COUNT(*) AS n FROM series"),
            items: count("SELECT COUNT(*) AS n FROM items"),
            assets: count("SELECT COUNT(*) AS n FROM assets"),
            finished: count(
              "SELECT COUNT(*) AS n FROM progress WHERE child_id = ? AND finished = 1",
              child.id
            ),
          },
        });
      }

      /* ---------------- 内容 ---------------- */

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
          .prepare(
            "SELECT id, item_id, rel_path, mime, size_bytes, role, duration_s FROM assets WHERE item_id = ? ORDER BY role"
          )
          .all(id);

        const child = ensureChild(db, url.searchParams.get("childId"));
        const progress =
          db.prepare("SELECT * FROM progress WHERE child_id = ? AND item_id = ?").get(child.id, id) ?? null;

        return sendJson(res, 200, { item, assets, progress, childId: child.id });
      }

      /* ---------------- 学习进度 ---------------- */

      if (p === "/api/progress" && method === "POST") {
        const body = await readJson(req);
        const child = ensureChild(db, body.childId as string | undefined);
        const itemId = String(body.itemId ?? "");
        if (!itemId) return sendJson(res, 400, { error: "itemId required" });

        const exists = db.prepare("SELECT 1 AS x FROM items WHERE id = ?").get(itemId);
        if (!exists) return sendJson(res, 404, { error: "item not found" });

        const position = Math.max(0, Number(body.position ?? 0) || 0);
        const finished = body.finished ? 1 : 0;
        // countPlay：本次访问第一次上报；forcePlay：用户明确点了「标记读完」，
        // 不论这次是否已经计过，都算又读了一遍。
        const bump = body.countPlay || body.forcePlay ? 1 : 0;

        db.prepare(
          `INSERT INTO progress (child_id, item_id, position, finished, play_count, updated_at)
           VALUES (?, ?, ?, ?, ?, datetime('now','localtime'))
           ON CONFLICT(child_id, item_id) DO UPDATE SET
             position   = excluded.position,
             finished   = MAX(progress.finished, excluded.finished),
             play_count = progress.play_count + ?,
             updated_at = datetime('now','localtime')`
        ).run(child.id, itemId, position, finished, bump, bump);

        // 读完 / 听完 / 跟读完 → 记「读一本书」的对应步骤
        // 步骤齐了，markStep 会自动给任务打勾（唯一写入路径）
        if (finished) {
          const wanted = typeof body.step === "string" ? body.step : "";
          const todayRead = db
            .prepare("SELECT item_id FROM day_tasks WHERE child_id = ? AND date = ? AND task = 'read'")
            .get(child.id, dateKey()) as { item_id: string | null } | undefined;

          if (todayRead?.item_id === itemId) {
            // 没传 step 的老调用按「读完」算
            markStep(db, child.id, "read", ["listen", "read", "speak"].includes(wanted) ? wanted : "read", itemId);
          } else {
            // 不是今天这本书：只有看动画还会自动勾任务（其它书只记进度）
            if (taskForItem(db, itemId) === "video") autoTick(db, child.id, "video");
          }
        }

        const row = db
          .prepare("SELECT * FROM progress WHERE child_id = ? AND item_id = ?")
          .get(child.id, itemId);
        return sendJson(res, 200, row);
      }

      if (p === "/api/sessions" && method === "POST") {
        const body = await readJson(req);
        const child = ensureChild(db, body.childId as string | undefined);
        const minutes = Math.max(0, Math.min(600, Number(body.minutes ?? 0) || 0));
        const kind = ["read", "listen", "watch"].includes(String(body.kind)) ? String(body.kind) : "watch";
        const itemId = body.itemId ? String(body.itemId) : null;

        db.prepare(
          `INSERT INTO sessions (id, child_id, item_id, kind, started_at, minutes)
           VALUES (?, ?, ?, ?, datetime('now','localtime'), ?)`
        ).run(randomUUID(), child.id, itemId, kind, minutes);

        // 学习行为自动勾上对应任务；老师手动勾选的是 phonics
        autoTick(db, child.id, SESSION_TO_TASK[kind as "read" | "listen" | "watch"]);

        return sendJson(res, 201, { ok: true, childId: child.id });
      }

      if (p === "/api/shelf" && method === "GET") {
        const child = ensureChild(db, url.searchParams.get("childId"));
        return sendJson(res, 200, buildShelf(db, child.id, child.level));
      }

      if (p === "/api/stats/week" && method === "GET") {
        const child = ensureChild(db, url.searchParams.get("childId"));
        const days = Number(url.searchParams.get("days") ?? 7);
        return sendJson(res, 200, buildWeek(db, child.id, days));
      }

      /* ---------------- 资源管理（本地 / NAS） ---------------- */

      if (p === "/api/roots" && method === "GET") {
        return sendJson(res, 200, listRoots(db));
      }

      if (p === "/api/roots" && method === "POST") {
        const body = await readJson(req);
        try {
          const row = await addRoot(db, {
            name: body.name ? String(body.name) : undefined,
            path: String(body.path ?? ""),
            kind: body.kind ? String(body.kind) : undefined,
          }, nas);
          return sendJson(res, 201, row);
        } catch (e) {
          const msg = (e as Error).message;
          const status = msg === "PATH_NOT_FOUND" || msg === "NOT_A_DIRECTORY" ? 400 : 500;
          return sendJson(res, status, { error: msg });
        }
      }

      const mRoot = /^\/api\/roots\/([^/]+)$/.exec(p);
      if (mRoot && method === "DELETE") {
        const ok = removeRoot(db, decodeURIComponent(mRoot[1]));
        return sendJson(res, ok ? 200 : 404, { ok });
      }

      const mRootScan = /^\/api\/roots\/([^/]+)\/scan$/.exec(p);
      if (mRootScan && method === "POST") {
        try {
          return sendJson(res, 200, await scanRoot(db, decodeURIComponent(mRootScan[1]), nas));
        } catch (e) {
          return sendJson(res, 404, { error: (e as Error).message });
        }
      }

      if (p === "/api/scan" && method === "POST") {
        return sendJson(res, 200, { results: await scanAllRoots(db, nas) });
      }

      if (p === "/api/resources" && method === "GET") {
        const data = queryResources(db, {
          rootId: url.searchParams.get("rootId"),
          cat: url.searchParams.get("cat"),
          kind: url.searchParams.get("kind"),
          level: url.searchParams.get("level"),
          collection: url.searchParams.get("collection"),
          collectionLevel: url.searchParams.get("clevel"),
          q: url.searchParams.get("q"),
          limit: Number(url.searchParams.get("limit") ?? 100),
          offset: Number(url.searchParams.get("offset") ?? 0),
        });
        return sendJson(res, 200, data);
      }

      if (p === "/api/resources/stats" && method === "GET") {
        return sendJson(res, 200, resourceStats(db));
      }

      const mResFile = /^\/resources\/([^/]+)\/file$/.exec(p);
      if (mResFile && (method === "GET" || method === "HEAD")) {
        const file = resolveResourceFile(db, decodeURIComponent(mResFile[1]));
        if (!file) return sendJson(res, 404, { error: "resource not found" });

        if (file.source === "local") {
          return streamFile(req, res, file.absPath, mimeOf(file.absPath));
        }

        // NAS 远程文件：透传 Range，边下边发
        if (!nas) return sendJson(res, 503, { error: "NAS 未配置" });
        return proxyFromNas(req, res, nas, file.remotePath, mimeOf(file.name), dataDir);
      }

      /* ---------------- 分级书架（按系列/级别） ---------------- */

      if (p === "/api/shelf/summary" && method === "GET") {
        const child = ensureChild(db);
        return sendJson(res, 200, buildShelfSummary(db, child.id));
      }

      if (p === "/api/shelf/books" && method === "GET") {
        const child = ensureChild(db);
        return sendJson(
          res,
          200,
          buildShelfBooksByLevel(
            db,
            child.id,
            url.searchParams.get("series"),
            url.searchParams.get("level"),
            Number(url.searchParams.get("limit") ?? 300),
            Number(url.searchParams.get("offset") ?? 0),
            url.searchParams.get("q")
          )
        );
      }

      if (p === "/api/shelf/next" && method === "GET") {
        const child = ensureChild(db);
        const itemId = url.searchParams.get("itemId") ?? "";
        return sendJson(res, 200, { next: itemId ? nextBookAfter(db, child.id, itemId) : null });
      }

      /* ---------------- 动画 / 音频 ---------------- */

      /* 新版动画菜单：档 → 部 → 集（2026-12-18 NAS 重分类后） */
      if (p === "/api/roadmap" && method === "GET") {
        const child = ensureChild(db);
        const level = url.searchParams.get("level") ?? child.level ?? "";
        const payload = buildRoadmap(db, child.id, level);
        if (!payload) return sendJson(res, 400, { error: "不认识的 RAZ 级别: " + level });
        return sendJson(res, 200, payload);
      }

      if (p === "/api/animation/tiers" && method === "GET") {
        return sendJson(res, 200, { tiers: listAnimTiers(db) });
      }

      if (p === "/api/animation/series" && method === "GET") {
        const tier = url.searchParams.get("tier") ?? "01";
        const child = ensureChild(db);
        return sendJson(res, 200, { tier, series: listAnimSeries(db, tier, child.id) });
      }

      if (p === "/api/animation/episodes" && method === "GET") {
        const child = ensureChild(db);
        const series = url.searchParams.get("series") ?? "";
        const detail = getAnimSeries(db, child.id, series, url.searchParams.get("variant"));
        if (!detail) return sendJson(res, 404, { error: "没有这部动画" });
        return sendJson(res, 200, detail);
      }

      if (p === "/api/media/collections" && method === "GET") {
        const child = ensureChild(db);
        const kind = url.searchParams.get("kind") === "audio" ? "audio" : "video";
        return sendJson(res, 200, buildMediaCollections(db, child.id, kind));
      }

      if (p === "/api/media/items" && method === "GET") {
        const child = ensureChild(db);
        const kind = url.searchParams.get("kind") === "audio" ? "audio" : "video";
        return sendJson(
          res,
          200,
          buildMediaItems(db, child.id, kind, {
            collection: url.searchParams.get("collection"),
            group: url.searchParams.get("group"),
            limit: Number(url.searchParams.get("limit") ?? 200),
            offset: Number(url.searchParams.get("offset") ?? 0),
          })
        );
      }

      const mMediaProgress = /^\/api\/media\/([^/]+)\/progress$/.exec(p);
      if (mMediaProgress && method === "POST") {
        const child = ensureChild(db);
        const body = await readJson(req);
        const id = decodeURIComponent(mMediaProgress[1]);
        try {
          const wasFinished = body.finished !== false;
          markResourceProgress(db, child.id, id, {
            finished: body.finished === undefined ? undefined : body.finished !== false,
            position:
              body.position === undefined
                ? undefined
                : body.position === null
                ? null
                : Number(body.position),
          });
          if (wasFinished) {
            const kind = db.prepare("SELECT kind FROM resources WHERE id = ?").get(id) as
              | { kind: string }
              | undefined;
            autoTick(db, child.id, kind?.kind === "audio" ? "listen" : "video");
          }
          return sendJson(res, 200, { ok: true });
        } catch (e) {
          return sendJson(res, 404, { error: (e as Error).message });
        }
      }

      /* ---------------- 书架（实体书 / 任意书） ---------------- */

      const shelfPayload = (child: { id: string; level: string | null }) => {
        const data = buildShelfBooks(db, child.id);
        return { ...data, suggest: suggestBooks(data.books, 3, child.level) };
      };
      if (p === "/api/books" && method === "GET") {
        const child = ensureChild(db, url.searchParams.get("childId"));
        const data = buildShelfBooks(db, child.id);
        return sendJson(res, 200, shelfPayload(child));
      }

      if (p === "/api/books" && method === "POST") {
        const body = await readJson(req);
        const child = ensureChild(db, body.childId as string | undefined);
        try {
          const row = addBook(db, child.id, {
            title: String(body.title ?? ""),
            level: body.level ? String(body.level) : null,
            targetReads: Number(body.targetReads ?? 3),
          });
          return sendJson(res, 201, row);
        } catch (e) {
          return sendJson(res, 400, { error: (e as Error).message });
        }
      }

      if (p === "/api/books/bulk" && method === "POST") {
        const body = await readJson(req, 2_000_000);
        const child = ensureChild(db, body.childId as string | undefined);
        try {
          return sendJson(res, 200, addBulkBooks(db, child.id, String(body.text ?? "")));
        } catch (e) {
          return sendJson(res, 400, { error: (e as Error).message });
        }
      }

      const mBookRead = /^\/api\/books\/([^/]+)\/read$/.exec(p);
      if (mBookRead && method === "POST") {
        const body = await readJson(req);
        const child = ensureChild(db, body.childId as string | undefined);
        try {
          logRead(db, child.id, decodeURIComponent(mBookRead[1]), Number(body.minutes ?? 10), undefined, body.difficulty ? String(body.difficulty) : null);
          return sendJson(res, 200, shelfPayload(child));
        } catch (e) {
          return sendJson(res, 404, { error: (e as Error).message });
        }
      }

      const mBookDiff = /^\/api\/books\/([^/]+)\/difficulty$/.exec(p);
      if (mBookDiff && method === "POST") {
        const body = await readJson(req);
        const child = ensureChild(db, body.childId as string | undefined);
        try {
          setLastDifficulty(db, child.id, decodeURIComponent(mBookDiff[1]), String(body.difficulty ?? ""));
          return sendJson(res, 200, shelfPayload(child));
        } catch (e) {
          return sendJson(res, 404, { error: (e as Error).message });
        }
      }
      const mBookMastered = /^\/api\/books\/([^/]+)\/mastered$/.exec(p);
      if (mBookMastered && method === "POST") {
        const body = await readJson(req);
        const child = ensureChild(db, body.childId as string | undefined);
        try {
          setMastered(db, child.id, decodeURIComponent(mBookMastered[1]), body.mastered !== false);
          return sendJson(res, 200, shelfPayload(child));
        } catch (e) {
          return sendJson(res, 404, { error: (e as Error).message });
        }
      }

      const mBook = /^\/api\/books\/([^/]+)$/.exec(p);
      if (mBook && method === "DELETE") {
        const child = ensureChild(db, url.searchParams.get("childId"));
        const ok = removeBook(db, child.id, decodeURIComponent(mBook[1]));
        return sendJson(res, ok ? 200 : 404, { ok });
      }

      /* ---------------- 经典书单 / 拼读 / 高频词 / 设置 ---------------- */

      if (p === "/api/catalog" && method === "GET") {
        return sendJson(res, 200, buildCatalog(db));
      }

      const mCatalog = /^\/api\/catalog\/([^/]+)\/mark$/.exec(p);
      if (mCatalog && method === "POST") {
        const body = await readJson(req);
        try {
          markCatalog(db, decodeURIComponent(mCatalog[1]), {
            bought: body.bought === undefined ? undefined : !!body.bought,
            ebookUrl:
              body.ebookUrl === undefined ? undefined : body.ebookUrl ? String(body.ebookUrl) : null,
          });
          return sendJson(res, 200, { ok: true });
        } catch (e) {
          return sendJson(res, 404, { error: (e as Error).message });
        }
      }

      if (p === "/api/phonics" && method === "GET") {
        const child = ensureChild(db, url.searchParams.get("childId"));
        return sendJson(res, 200, buildPhonics(db, child.id));
      }

      const mStage = /^\/api\/phonics\/([^/]+)\/toggle$/.exec(p);
      if (mStage && method === "POST") {
        const body = await readJson(req);
        const child = ensureChild(db, body.childId as string | undefined);
        try {
          const stageDone = body.done !== false;
          toggleStage(db, child.id, decodeURIComponent(mStage[1]), stageDone);
          // 完成一个拼读阶段自动勾上「拼读 5 分钟」，不用手动点
          if (stageDone) autoTick(db, child.id, "phonics");
          return sendJson(res, 200, buildPhonics(db, child.id));
        } catch (e) {
          return sendJson(res, 404, { error: (e as Error).message });
        }
      }

      if (p === "/api/phonics/word" && method === "POST") {
        const body = await readJson(req);
        const child = ensureChild(db, body.childId as string | undefined);
        try {
          const known = body.known !== false;
          const word = String(body.word ?? "");
          setPhonicsWord(db, child.id, word, known);
          // 一个阶段认识满 8 个词 → 这一关自动过 + 今日拼读任务打勾
          let stageJustDone: string | null = null;
          let knownInStage = 0;
          if (known) {
            const sid = phonicsStageOfWord(word);
            if (sid) {
              knownInStage = countPhonicsKnown(db, child.id, sid);
              if (knownInStage >= PHONICS_STAGE_NEED) {
                const before = db
                  .prepare("SELECT done FROM phonics_progress WHERE child_id = ? AND stage_id = ?")
                  .get(child.id, sid) as { done: number } | undefined;
                toggleStage(db, child.id, sid, true);
                autoTick(db, child.id, "phonics");
                if (!before?.done) stageJustDone = sid;
              }
            }
          }
          return sendJson(res, 200, { ok: true, stageJustDone, knownInStage });
        } catch (e) {
          return sendJson(res, 400, { error: (e as Error).message });
        }
      }

      if (p === "/api/sight" && method === "GET") {
        const child = ensureChild(db, url.searchParams.get("childId"));
        return sendJson(res, 200, buildSight(db, child.id));
      }

      if (p === "/api/sight/word" && method === "POST") {
        const body = await readJson(req);
        const child = ensureChild(db, body.childId as string | undefined);
        try {
          setSightWord(db, child.id, String(body.word ?? ""), body.known !== false);
          if (body.known !== false) autoTick(db, child.id, "sight");
          return sendJson(res, 200, buildSight(db, child.id));
        } catch (e) {
          return sendJson(res, 400, { error: (e as Error).message });
        }
      }

      if (p === "/api/child" && method === "PUT") {
        const body = await readJson(req);
        const child = ensureChild(db, body.childId as string | undefined);
        try {
          updateChild(db, child.id, {
            name: body.name === undefined ? undefined : String(body.name),
            avatar: body.avatar === undefined ? undefined : String(body.avatar),
            level: body.level === undefined ? undefined : String(body.level),
            targetLevel: body.targetLevel === undefined ? undefined : String(body.targetLevel),
          });
          return sendJson(res, 200, ensureChild(db, child.id));
        } catch (e) {
          return sendJson(res, 404, { error: (e as Error).message });
        }
      }

      if (p === "/api/export" && method === "GET") {
        const all = (sql: string): unknown[] => db.prepare(sql).all() as unknown[];
        return sendJson(res, 200, {
          app: "英语学习中心 v2",
          exportedAt: new Date().toISOString(),
          children: all("SELECT * FROM children"),
          progress: all("SELECT * FROM progress"),
          dayTasks: all("SELECT * FROM day_tasks"),
          sessions: all("SELECT * FROM sessions"),
          recordings: all("SELECT id, child_id, item_id, label, rel_path, dur_s, created_at FROM recordings"),
          catalogMarks: all("SELECT * FROM catalog_marks"),
          phonicsProgress: all("SELECT * FROM phonics_progress"),
          phonicsWords: all("SELECT * FROM phonics_words"),
          sightProgress: all("SELECT * FROM sight_progress"),
          settings: all("SELECT * FROM app_settings"),
        });
      }

      if (p === "/api/import/v1" && method === "POST") {
        const body = await readJson(req, 8_000_000);
        const child = ensureChild(db, body.childId as string | undefined);
        try {
          return sendJson(res, 200, importV1(db, child.id, body.payload ?? body));
        } catch (e) {
          return sendJson(res, 500, { error: (e as Error).message });
        }
      }

      if (p === "/api/stats/calendar" && method === "GET") {
        const child = ensureChild(db, url.searchParams.get("childId"));
        const now = new Date();
        const year = Number(url.searchParams.get("year") ?? now.getFullYear());
        const month = Number(url.searchParams.get("month") ?? now.getMonth() + 1);
        if (!Number.isFinite(year) || month < 1 || month > 12) {
          return sendJson(res, 400, { error: "bad year/month" });
        }
        return sendJson(res, 200, buildCalendar(db, child.id, year, month));
      }
      if (p === "/api/coverage" && method === "GET") {
        return sendJson(res, 200, buildCoverage(db));
      }
      /* ---------------- 定级测评 / 能力画像 ---------------- */

      if (p === "/api/placement/items" && method === "GET") {
        return sendJson(res, 200, { items: PLACEMENT_ITEMS });
      }

      if (p === "/api/assessment" && method === "POST") {
        const body = await readJson(req);
        const child = ensureChild(db, body.childId as string | undefined);
        const answers = Array.isArray(body.answers) ? body.answers : [];
        const parsed = answers
          .filter((a: unknown) => a && typeof a === "object")
          .map((a: Record<string, unknown>) => ({
            level: String(a.level ?? ""),
            score: (Number(a.score) === 3 ? 3 : Number(a.score) === 2 ? 2 : 1) as 1 | 2 | 3,
          }))
          .filter((a: { level: string }) => PLACEMENT_ITEMS.some((it) => it.level === a.level));

        if (!parsed.length) return sendJson(res, 400, { error: "no answers" });

        const bp = (body.profile ?? {}) as Record<string, unknown>;
        const profile = {
          sightWords: bp.sightWords ? String(bp.sightWords) : undefined,
          phonics: bp.phonics ? String(bp.phonics) : undefined,
        };
        const result = scorePlacement(parsed, profile as never);
        const row = saveAssessment(db, child.id, result);

        // 把推荐级别写回孩子档案
        try {
          db.prepare("UPDATE children SET level = ? WHERE id = ?").run(result.recommendedLevel, child.id);
        } catch {
          /* 忽略 */
        }

        return sendJson(res, 201, { id: row.id, ...result });
      }

      if (p === "/api/assessment" && method === "GET") {
        const child = ensureChild(db, url.searchParams.get("childId"));
        const row = latestAssessment(db, child.id);
        return sendJson(res, 200, row ? { ...row, detail: JSON.parse(row.detail) } : null);
      }

      if (p === "/api/ability" && method === "GET") {
        const child = ensureChild(db, url.searchParams.get("childId"));
        return sendJson(res, 200, {
          child,
          ability: buildAbility(db, child.id),
          path: buildLevelPath(db, child.id, child.level, child.target_level),
          assessment: (() => {
            const r = latestAssessment(db, child.id);
            return r ? JSON.parse(r.detail) : null;
          })(),
        });
      }
      /* ---------------- 周目标 / 家长周报 ---------------- */

      if (p === "/api/goals" && method === "GET") {
        return sendJson(res, 200, getGoals(db));
      }

      if (p === "/api/goals" && method === "PUT") {
        const body = await readJson(req);
        return sendJson(res, 200, setGoals(db, { weeklyDays: Number(body.weeklyDays), dailyMinutes: Number(body.dailyMinutes) }));
      }

      if (p === "/api/report/week" && method === "GET") {
        const child = ensureChild(db, url.searchParams.get("childId"));
        return sendJson(res, 200, buildWeeklyReport(db, child.id, child.name));
      }
      if (p === "/api/library" && method === "GET") {
        return sendJson(res, 200, buildLibrary(db));
      }

      if (p === "/api/collections" && method === "GET") {
        return sendJson(res, 200, buildCollections(db));
      }

      if (p === "/api/materials" && method === "GET") {
        const kind = String(url.searchParams.get("kind") ?? "practice");
        const seriesId = url.searchParams.get("series");
        const level = url.searchParams.get("level");
        try {
          return sendJson(
            res,
            200,
            buildMaterials(db, kind as never, { seriesId, level })
          );
        } catch {
          return sendJson(res, 400, { error: "unknown kind" });
        }
      }
      /* ---------------- 备份 ---------------- */

      if (p === "/api/backups" && method === "GET") {
        return sendJson(res, 200, { backups: listBackups(dataDir) });
      }

      if (p === "/api/backups" && method === "POST") {
        try {
          const r = backupDatabase(db, dataDir);
          return sendJson(res, 200, { ok: true, created: r });
        } catch (e) {
          return sendJson(res, 500, { ok: false, error: (e as Error).message });
        }
      }

      /* ---------------- 极空间 ---------------- */

      if (p === "/api/nas/status" && method === "GET") {
        return sendJson(res, 200, {
          configured: !!nas,
          url: nas ? nas.url : null,
          username: nas ? nas.username.replace(/.(?=.{2})/g, "*") : null,
        });
      }

      if (p === "/api/nas/test" && method === "POST") {
        if (!nas) return sendJson(res, 400, { error: "没有配置 data/nas.json" });
        const body = await readJson(req);
        const remote = "/" + String(body.path ?? "/").replace(/^\/+/, "");
        try {
          const client = new WebDavClient(nas);
          const entries = await client.propfind(remote, 1);
          return sendJson(res, 200, {
            ok: true,
            path: remote,
            count: entries.length,
            dirs: entries.filter((e) => e.isDir).length,
            sample: entries.slice(0, 15).map((e) => (e.isDir ? "[D] " : "[F] ") + e.name),
          });
        } catch (e) {
          return sendJson(res, 502, { ok: false, error: (e as Error).message });
        }
      }

      // 手动触发：NAS 换了 IP 时扫局域网重新找（找到会写回 data/nas.json，并立刻生效）
      if (p === "/api/nas/rediscover" && method === "POST") {
        if (!nas) return sendJson(res, 400, { error: "没有配置 data/nas.json" });
        const before = nas.url;
        const url = await rediscoverNas(nas, dataDir);
        if (!url) {
          return sendJson(res, 200, {
            ok: false,
            error: "局域网里没找到 NAS —— 确认 NAS 开着、这台电脑和它在同一个 Wi-Fi",
          });
        }
        return sendJson(res, 200, { ok: true, url, changed: url !== before });
      }

      /* ---------------- 今日任务台 ---------------- */

      if (p === "/api/today" && method === "GET") {
        const child = ensureChild(db, url.searchParams.get("childId"));
        const raw = url.searchParams.get("date");
        const date = raw && /^\d{4}-\d{2}-\d{2}$/.test(raw) ? raw : dateKey();
        return sendJson(res, 200, {
          child,
          ...buildToday(db, child.id, child.level, date),
          recommend: buildRecommendations(db, child.id, child.level),
          goals: getGoals(db),
          week: buildWeekProgress(db, child.id),
          review: buildDueBooks(db, child.id),
          reviewSoon: buildUpcomingBooks(db, child.id),
        });
      }

      if (p === "/api/today/complete" && method === "POST") {
        const body = await readJson(req);
        const child = ensureChild(db, body.childId as string | undefined);
        const task = String(body.task ?? "");
        if (!isActiveTask(task)) return sendJson(res, 400, { error: "unknown task" });

        const rawDate = typeof body.date === "string" ? body.date : "";
        const date = /^\d{4}-\d{2}-\d{2}$/.test(rawDate) ? rawDate : dateKey();
        const done = body.done !== false;

        // 允许前端显式指定要做哪本书（覆盖当天已锁定的选题）
        if (body.itemId) {
          const itemId = String(body.itemId);
          const exists = db.prepare("SELECT 1 AS x FROM items WHERE id = ?").get(itemId);
          if (!exists) return sendJson(res, 404, { error: "item not found" });
          db.prepare(
            `INSERT INTO day_tasks (child_id, date, task, done, item_id) VALUES (?, ?, ?, 0, ?)
             ON CONFLICT(child_id, date, task) DO UPDATE SET item_id = excluded.item_id`
          ).run(child.id, date, task, itemId);
        }

        if (task === "read" && done) {
          // 手动「读完了」= 三步都算做过（书页上的「我读完了」按钮走这里）
          const r = db
            .prepare("SELECT item_id FROM day_tasks WHERE child_id = ? AND date = ? AND task = 'read'")
            .get(child.id, date) as { item_id: string | null } | undefined;
          for (const s of READ_STEPS.map((x) => x.id)) {
            markStep(db, child.id, "read", s, r?.item_id ?? null, date);
          }
          if (r?.item_id) {
            db.prepare(
              `INSERT INTO progress (child_id, item_id, position, finished, play_count, updated_at)
               VALUES (?, ?, 1, 1, 1, datetime('now','localtime'))
               ON CONFLICT(child_id, item_id) DO UPDATE SET finished = 1, updated_at = datetime('now','localtime')`
            ).run(child.id, r.item_id);
          }
        } else if (task === "read" && !done) {
          db.prepare("DELETE FROM task_steps WHERE child_id = ? AND date = ? AND task = 'read'").run(child.id, date);
          setTaskDone(db, child.id, date, task, false);
        } else {
          setTaskDone(db, child.id, date, task, done);
        }
        const payload = buildToday(db, child.id, child.level, date);
        return sendJson(res, 200, {
          ok: true,
          task: payload.tasks.find((t) => t.id === task) ?? null,
          stats: payload.stats,
        });
      }

      /* ---------------- 录音 ---------------- */

      if (p === "/api/recordings" && method === "POST") {
        const body = await readJson(req, 12_000_000);
        const child = ensureChild(db, body.childId as string | undefined);
        try {
          const row = saveRecording(db, dataDir, {
            childId: child.id,
            itemId: body.itemId ? String(body.itemId) : null,
            label: body.label ? String(body.label).slice(0, 120) : null,
            mime: String(body.mime ?? ""),
            dataUrl: String(body.dataUrl ?? ""),
            dur: Number(body.dur ?? 0),
          });
          // 录今天的书 → 记「跟读」步骤；录满 2 句才算
          const recItem = body.itemId ? String(body.itemId) : "";
          if (recItem) {
            const todayRead = db
              .prepare("SELECT item_id FROM day_tasks WHERE child_id = ? AND date = ? AND task = 'read'")
              .get(child.id, dateKey()) as { item_id: string | null } | undefined;
            if (todayRead?.item_id === recItem) {
              const cnt = db
                .prepare(
                  `SELECT COUNT(*) AS n FROM recordings
                    WHERE child_id = ? AND item_id = ? AND date(created_at, 'localtime') = date('now','localtime')`
                )
                .get(child.id, recItem) as { n: number };
              if (Number(cnt?.n ?? 0) >= SPEAK_STEP_NEED) {
                markStep(db, child.id, "read", "speak", recItem);
              }
            }
          }
          return sendJson(res, 201, row);
        } catch (e) {
          const msg = (e as Error).message;
          return sendJson(res, msg === "TOO_LARGE" ? 413 : 400, { error: msg });
        }
      }

      if (p === "/api/recordings" && method === "GET") {
        const child = ensureChild(db, url.searchParams.get("childId"));
        const itemId = url.searchParams.get("itemId");
        const limit = Number(url.searchParams.get("limit") ?? 100);
        return sendJson(res, 200, listRecordings(db, child.id, itemId, limit));
      }

      const mRec = /^\/recordings\/([^/]+)$/.exec(p);
      if (mRec && (method === "GET" || method === "HEAD")) {
        const id = decodeURIComponent(mRec[1]);
        const row = db.prepare("SELECT rel_path FROM recordings WHERE id = ?").get(id) as
          | { rel_path: string }
          | undefined;
        if (!row) return sendJson(res, 404, { error: "recording not found" });
        const abs = resolveRecording(dataDir, row.rel_path);
        if (!abs) return sendJson(res, 404, { error: "recording unavailable" });
        return streamFile(req, res, abs, mimeOf(abs));
      }

      /* ---------------- 逐句跟读 ---------------- */

      const mReadAlong = /^\/api\/items\/([^/]+)\/readalong$/.exec(p);
      if (mReadAlong && method === "GET") {
        const itemId = decodeURIComponent(mReadAlong[1]);
        const data = buildReadAlong(db, mediaRoot, itemId, resolveAssetPath);
        if (!data) return sendJson(res, 404, { error: "item not found" });
        return sendJson(res, 200, data);
      }

      /**
       * 一本书的「听读包」：
       *   - 句子（从 PDF 文字层抽的，按阅读顺序）
       *   - 书页布局（PDF 哪一页的哪一半、要不要转 180°）
       *   - 音频 / 正文 PDF 的 assetId
       */
      const mBookPack = /^\/api\/items\/([^/]+)\/bookpack$/.exec(p);
      if (mBookPack && method === "GET") {
        const itemId = decodeURIComponent(mBookPack[1]);
        const item = db.prepare("SELECT id, title, level FROM items WHERE id = ?").get(itemId) as
          | { id: string; title: string; level: string | null }
          | undefined;
        if (!item) return sendJson(res, 404, { error: "item not found" });

        const assets = db
          .prepare("SELECT id, role, mime FROM assets WHERE item_id = ? ORDER BY role")
          .all(itemId) as Array<{ id: string; role: string; mime: string }>;
        const audio = assets.find((a) => a.mime.startsWith("audio/"));
        const pdf = assets.find((a) => a.role === "book" && a.mime === "application/pdf") ?? assets.find((a) => a.mime === "application/pdf");

        const sentences = db
          .prepare("SELECT idx, page, text FROM book_sentences WHERE item_id = ? ORDER BY idx")
          .all(itemId);
        const pages = db
          .prepare("SELECT page, pdf_page AS pdfPage, x0, y0, x1, y1, rotate FROM book_pages WHERE item_id = ? ORDER BY page")
          .all(itemId);

        return sendJson(res, 200, {
          itemId: item.id,
          title: item.title,
          level: item.level,
          audioAssetId: audio?.id ?? null,
          pdfAssetId: pdf?.id ?? null,
          sentences,
          pages,
        });
      }

      /* ---------------- 书封面 ---------------- */

      const mCover = /^\/covers\/([^/]+)$/.exec(p);
      if (mCover && method === "GET") {
        const itemId = decodeURIComponent(mCover[1]);
        try {
          const cover = getCover(db, dataDir, mediaRoot, itemId, resolveAssetPath);
          if (!cover) {
            res.writeHead(404, { "Content-Type": "text/plain" });
            res.end("no cover");
            return;
          }
          res.writeHead(200, {
            "Content-Type": cover.contentType,
            "Content-Length": String(cover.data.length),
            "Cache-Control": "public, max-age=86400",
          });
          res.end(cover.data);
        } catch {
          res.writeHead(404, { "Content-Type": "text/plain" });
          res.end("no cover");
        }
        return;
      }

      /* ---------------- 视频缩略图（动画的集 / 部） ---------------- */

      const mThumb = /^\/api\/thumb\/([^/]+)$/.exec(p);
      if (mThumb && (method === "GET" || method === "HEAD")) {
        const id = decodeURIComponent(mThumb[1]);
        let buf = readThumb(dataDir, id);
        if (!buf) {
          const row = db.prepare("SELECT series FROM resources WHERE id = ?").get(id) as
            | { series: string | null }
            | undefined;
          if (!row) return sendJson(res, 404, { error: "no resource" });
          const host = req.headers.host || "127.0.0.1:8080";
          const url = "http://" + host + "/resources/" + encodeURIComponent(id) + "/file";
          await ensureThumb(dataDir, id, url, thumbAtSec(row.series));
          buf = readThumb(dataDir, id);
        }
        if (!buf) return sendJson(res, 404, { error: "no thumb" });
        res.writeHead(200, {
          "Content-Type": "image/jpeg",
          "Content-Length": String(buf.length),
          "Cache-Control": "public, max-age=86400",
        });
        res.end(buf);
        return;
      }

      /* ---------------- 媒体 ---------------- */

      const mMedia = /^\/media\/([^/]+)$/.exec(p);
      if (mMedia && (method === "GET" || method === "HEAD")) {
        const assetId = decodeURIComponent(mMedia[1]);
        const row = db.prepare("SELECT rel_path, mime, source FROM assets WHERE id = ?").get(assetId) as
          | { rel_path: string; mime: string; source?: string | null }
          | undefined;
        if (!row) return sendJson(res, 404, { error: "asset not found" });

        // 远程载体（极空间）：不下载，直接流式代理
        if (row.source === "webdav") {
          if (!nas) return sendJson(res, 503, { error: "NAS 未配置" });
        return proxyFromNas(req, res, nas, row.rel_path, row.mime || mimeOf(row.rel_path), dataDir);
        }

        const abs = resolveAssetPath(mediaRoot, row.rel_path);
        if (!abs) return sendJson(res, 404, { error: "asset unavailable" });

        return streamFile(req, res, abs, row.mime || mimeOf(abs));
      }

      /* ---------------- 静态资源 ---------------- */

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
