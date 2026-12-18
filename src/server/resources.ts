import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import type { DatabaseSync } from "node:sqlite";
import { classify } from "../shared/classify.ts";
import { classifyResource } from "./resourceClass.ts";
import { joinInsideRoot } from "../shared/paths.ts";
import { WebDavClient } from "./webdav.ts";
import type { NasConfig } from "./webdav.ts";

/** 遍历时跳过的目录：系统目录 + 版本库 + 包目录 */
const SKIP_DIRS = new Set([
  "node_modules",
  ".git",
  ".svn",
  "@eaDir",
  "#recycle",
  "$RECYCLE.BIN",
  "System Volume Information",
  ".Trash",
  ".Trashes",
  "lost+found",
]);

const SKIP_FILES = new Set(["thumbs.db", "desktop.ini", "filelist.txt", ".ds_store"]);

const MAX_FILES = 90000;
const MAX_DEPTH = 14;

export interface RootRow {
  id: string;
  name: string;
  path: string;
  kind: string;
  enabled: number;
  last_scan_at: string | null;
  file_count: number;
  created_at: string;
}

export interface ResourceRow {
  id: string;
  root_id: string;
  rel_path: string;
  name: string;
  ext: string;
  kind: string;
  cat: string;
  level: string | null;
  size_bytes: number;
  mtime: number | null;
}

export function stableResourceId(rootId: string, relPath: string): string {
  return "res_" + createHash("sha1").update(rootId + "|" + relPath).digest("hex").slice(0, 14);
}

/* ---------------- 资源根 ---------------- */

export function listRoots(db: DatabaseSync): RootRow[] {
  return db
    .prepare("SELECT * FROM resource_roots ORDER BY created_at")
    .all() as unknown as RootRow[];
}

function isJunkFile(name: string): boolean {
  const lower = name.toLowerCase();
  if (SKIP_FILES.has(lower)) return true;
  if (lower.endsWith(".kes")) return true; // 点读笔文件不收录
  if (lower.endsWith(".baiduyun.uploading.cfg")) return true;
  if (lower.endsWith(".cfg") && lower.includes(".baiduyun.")) return true;
  return false;
}

export async function addRoot(
  db: DatabaseSync,
  input: { name?: string; path: string; kind?: string },
  nas?: NasConfig | null
): Promise<RootRow> {
  const kind = input.kind === "nas" || input.kind === "webdav" || input.kind === "docker" ? input.kind : "local";

  if (kind === "webdav") {
    if (!nas) throw new Error("NAS_NOT_CONFIGURED");
    const client = new WebDavClient(nas);
    const remote = "/" + String(input.path || "/").replace(/^\/+/, "");
    const entries = await client.propfind(remote, 0);
    void entries; // 能列出来就说明认证和路径都没问题
    const id = "root_" + createHash("sha1").update("webdav://" + nas.url + remote).digest("hex").slice(0, 12);
    const name = (input.name ?? (remote === "/" ? "极空间" : path.posix.basename(remote))).slice(0, 60);
    db.prepare(
      `INSERT INTO resource_roots (id, name, path, kind) VALUES (?, ?, ?, 'webdav')
       ON CONFLICT(id) DO UPDATE SET name = excluded.name, enabled = 1`
    ).run(id, name, remote);
    return db.prepare("SELECT * FROM resource_roots WHERE id = ?").get(id) as unknown as RootRow;
  }

  const abs = path.resolve(input.path);
  if (!fs.existsSync(abs)) throw new Error("PATH_NOT_FOUND");
  if (!fs.statSync(abs).isDirectory()) throw new Error("NOT_A_DIRECTORY");

  const id = "root_" + createHash("sha1").update(abs).digest("hex").slice(0, 12);
  const name = (input.name ?? path.basename(abs) ?? abs).slice(0, 60);

  db.prepare(
    `INSERT INTO resource_roots (id, name, path, kind) VALUES (?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET name = excluded.name, enabled = 1`
  ).run(id, name, abs, kind);

  return db.prepare("SELECT * FROM resource_roots WHERE id = ?").get(id) as unknown as RootRow;
}

export function removeRoot(db: DatabaseSync, id: string): boolean {
  const r = db.prepare("DELETE FROM resource_roots WHERE id = ?").run(id);
  return Number(r.changes) > 0;
}

/* ---------------- 扫描 ---------------- */

export interface ScanResult {
  rootId: string;
  rootName: string;
  scanned: number;
  added: number;
  removed: number;
  skipped: number;
  error?: string;
}

interface ScannedFile {
  rel: string;
  size: number;
  mtime: number;
}

function walkLocal(root: string): ScannedFile[] {
  const out: ScannedFile[] = [];

  const visit = (dir: string, relDir: string, depth: number): void => {
    if (out.length >= MAX_FILES || depth > MAX_DEPTH) return;
    let ents: fs.Dirent[];
    try {
      ents = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const e of ents) {
      if (out.length >= MAX_FILES) return;
      if (e.name.startsWith(".")) continue;

      const abs = path.join(dir, e.name);
      const rel = relDir ? relDir + "/" + e.name : e.name;

      if (e.isDirectory()) {
        if (SKIP_DIRS.has(e.name)) continue;
        visit(abs, rel, depth + 1);
      } else if (e.isFile()) {
        if (isJunkFile(e.name)) continue;
        let size = 0;
        let mtime = 0;
        try {
          const st = fs.statSync(abs);
          size = st.size;
          mtime = Math.floor(st.mtimeMs);
        } catch {
          continue;
        }
        out.push({ rel, size, mtime });
      }
    }
  };

  visit(root, "", 0);
  return out;
}

async function walkWebdav(remoteRoot: string, nas: NasConfig): Promise<ScannedFile[]> {
  const client = new WebDavClient(nas);
  const entries = await client.walk(remoteRoot, MAX_FILES, MAX_DEPTH, 8, (found, dirsDone) => {
    // 每 50 个目录打一次进度，便于在服务日志里看扫描是否还在动
    if (dirsDone % 50 === 0) {
      console.log("  [NAS 扫描] 已处理 " + dirsDone + " 个目录，发现 " + found + " 项");
    }
  });
  const base = remoteRoot.replace(/\/+$/, "") || "/";

  const out: ScannedFile[] = [];
  for (const e of entries) {
    if (e.isDir) continue;
    const name = e.path.split("/").pop() ?? "";
    if (isJunkFile(name)) continue;
    let rel = e.path;
    if (rel.startsWith(base)) rel = rel.slice(base.length);
    rel = rel.replace(/^\/+/, "");
    if (!rel) continue;
    out.push({ rel, size: e.size, mtime: e.mtime ?? 0 });
  }
  return out;
}

/** 扫描一个资源根：全量重建该根的索引 */
export async function scanRoot(
  db: DatabaseSync,
  rootId: string,
  nas?: NasConfig | null
): Promise<ScanResult> {
  const root = db.prepare("SELECT * FROM resource_roots WHERE id = ?").get(rootId) as
    | RootRow
    | undefined;
  if (!root) throw new Error("ROOT_NOT_FOUND");

  const result: ScanResult = {
    rootId,
    rootName: root.name,
    scanned: 0,
    added: 0,
    removed: 0,
    skipped: 0,
  };

  let files: ScannedFile[] = [];

  if (root.kind === "webdav") {
    if (!nas) {
      result.error = "没有配置 data/nas.json";
      return result;
    }
    try {
      files = await walkWebdav(root.path, nas);
    } catch (e) {
      result.error = (e as Error).message;
      return result;
    }
  } else {
    if (!fs.existsSync(root.path)) {
      result.error = "路径不存在（NAS 未挂载？）";
      return result;
    }
    files = walkLocal(root.path);
  }

  result.scanned = files.length;

  const before = Number(
    (db.prepare("SELECT COUNT(*) AS n FROM resources WHERE root_id = ?").get(rootId) as { n: number }).n
  );

  db.exec("BEGIN");
  try {
    db.prepare("DELETE FROM resources WHERE root_id = ?").run(rootId);
    const ins = db.prepare(
      `INSERT INTO resources
         (id, root_id, rel_path, name, ext, kind, cat, level, size_bytes, mtime,
          collection, collection_name, collection_category, collection_level,
          purpose, series, series_name, tier, variant, difficulty)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );
    for (const f of files) {
      const base = f.rel.split("/").pop() ?? f.rel;
      const dot = base.lastIndexOf(".");
      const ext = dot > 0 ? base.slice(dot + 1).toLowerCase() : "";
      const name = dot > 0 ? base.slice(0, dot) : base;
      const { kind, cat, level } = classify(f.rel);
      const cls = classifyResource(f.rel, ext);
      ins.run(
        stableResourceId(rootId, f.rel),
        rootId,
        f.rel,
        name,
        ext,
        kind,
        cat,
        level || null,
        f.size,
        f.mtime,
        // 旧 collection* 字段保留，等于新的「系列 / 用途 / 难度」（音频菜单还靠它）
        cls.series,
        cls.seriesName,
        cls.purpose,
        cls.difficulty,
        cls.purpose,
        cls.series,
        cls.seriesName,
        cls.tier,
        cls.variant,
        cls.difficulty
      );
    }
    db.prepare(
      "UPDATE resource_roots SET last_scan_at = datetime('now','localtime'), file_count = ? WHERE id = ?"
    ).run(files.length, rootId);
    db.exec("COMMIT");
  } catch (e) {
    db.exec("ROLLBACK");
    throw e;
  }

  result.added = Math.max(0, files.length - before);
  result.removed = Math.max(0, before - files.length);
  return result;
}

export async function scanAllRoots(db: DatabaseSync, nas?: NasConfig | null): Promise<ScanResult[]> {
  const roots = listRoots(db).filter((r) => r.enabled);
  const out: ScanResult[] = [];
  for (const r of roots) {
    try {
      out.push(await scanRoot(db, r.id, nas));
    } catch (e) {
      out.push({
        rootId: r.id,
        rootName: r.name,
        scanned: 0,
        added: 0,
        removed: 0,
        skipped: 0,
        error: (e as Error).message,
      });
    }
  }
  return out;
}

/* ---------------- 查询 ---------------- */

export interface ResourceQuery {
  rootId?: string | null;
  cat?: string | null;
  kind?: string | null;
  level?: string | null;
  collection?: string | null;
  collectionLevel?: string | null;
  q?: string | null;
  limit?: number;
  offset?: number;
}

export function queryResources(
  db: DatabaseSync,
  query: ResourceQuery
): { rows: ResourceRow[]; total: number } {
  const where: string[] = [];
  const params: Array<string | number> = [];

  if (query.rootId) {
    where.push("r.root_id = ?");
    params.push(query.rootId);
  }
  if (query.cat && query.cat !== "all") {
    where.push("r.cat = ?");
    params.push(query.cat);
  }
  if (query.kind && query.kind !== "all") {
    where.push("r.kind = ?");
    params.push(query.kind);
  }
  if (query.level && query.level !== "all") {
    where.push("r.level = ?");
    params.push(query.level);
  }
  if (query.collection && query.collection !== "all") {
    where.push("r.collection = ?");
    params.push(query.collection);
  }
  if (query.collectionLevel && query.collectionLevel !== "all") {
    where.push("r.collection_level = ?");
    params.push(query.collectionLevel);
  }
  if (query.q) {
    where.push("(r.rel_path LIKE ? OR r.name LIKE ?)");
    const like = "%" + query.q + "%";
    params.push(like, like);
  }

  const clause = where.length ? "WHERE " + where.join(" AND ") : "";
  const limit = Math.min(Math.max(query.limit ?? 100, 1), 1000);
  const offset = Math.max(query.offset ?? 0, 0);

  const total = Number(
    (db.prepare(`SELECT COUNT(*) AS n FROM resources r ${clause}`).get(...params) as { n: number }).n
  );
  const rows = db
    .prepare(
      `SELECT r.* FROM resources r ${clause}
       ORDER BY r.rel_path
       LIMIT ? OFFSET ?`
    )
    .all(...params, limit, offset) as unknown as ResourceRow[];

  return { rows, total };
}

export interface ResourceStats {
  total: number;
  byKind: Array<{ id: string; n: number; bytes: number }>;
  byCat: Array<{ id: string; n: number; bytes: number }>;
  byLevel: Array<{ id: string; n: number }>;
  roots: Array<{ id: string; name: string; path: string; kind: string; files: number; last_scan_at: string | null }>;
}

export function resourceStats(db: DatabaseSync): ResourceStats {
  const total = Number((db.prepare("SELECT COUNT(*) AS n FROM resources").get() as { n: number }).n);

  const byKind = db
    .prepare("SELECT kind AS id, COUNT(*) AS n, SUM(size_bytes) AS bytes FROM resources GROUP BY kind ORDER BY n DESC")
    .all() as Array<{ id: string; n: number; bytes: number }>;

  const byCat = db
    .prepare("SELECT cat AS id, COUNT(*) AS n, SUM(size_bytes) AS bytes FROM resources GROUP BY cat ORDER BY n DESC")
    .all() as Array<{ id: string; n: number; bytes: number }>;

  const byLevel = db
    .prepare(
      "SELECT level AS id, COUNT(*) AS n FROM resources WHERE level IS NOT NULL AND level <> '' GROUP BY level ORDER BY n DESC"
    )
    .all() as Array<{ id: string; n: number }>;

  const roots = db
    .prepare(
      "SELECT id, name, path, kind, file_count AS files, last_scan_at FROM resource_roots ORDER BY created_at"
    )
    .all() as Array<{ id: string; name: string; path: string; kind: string; files: number; last_scan_at: string | null }>;

  return { total, byKind, byCat, byLevel, roots };
}

/** 定位资源对应的文件来源：本地路径 or NAS 远程路径 */
export type ResolvedResource =
  | { source: "local"; absPath: string; name: string }
  | { source: "webdav"; remotePath: string; name: string };

export function resolveResourceFile(db: DatabaseSync, resourceId: string): ResolvedResource | null {
  const row = db
    .prepare(
      `SELECT r.rel_path, r.name, r.ext, ro.path AS root_path, ro.kind AS root_kind
         FROM resources r JOIN resource_roots ro ON ro.id = r.root_id
        WHERE r.id = ?`
    )
    .get(resourceId) as
    | { rel_path: string; name: string; ext: string; root_path: string; root_kind: string }
    | undefined;
  if (!row) return null;

  const fileName = row.name + (row.ext ? "." + row.ext : "");

  if (row.root_kind === "webdav") {
    const base = row.root_path.replace(/\/+$/, "");
    return { source: "webdav", remotePath: base + "/" + row.rel_path, name: fileName };
  }

  let abs: string;
  try {
    abs = joinInsideRoot(row.root_path, row.rel_path);
  } catch {
    return null;
  }
  if (!fs.existsSync(abs)) return null;
  return { source: "local", absPath: abs, name: fileName };
}
