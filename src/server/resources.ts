import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import type { DatabaseSync } from "node:sqlite";
import { classify } from "../shared/classify.ts";
import { joinInsideRoot } from "../shared/paths.ts";

/** 遍历时跳过的目录：系统目录 + 版本库 + 包目录 */
const SKIP_DIRS = new Set([
  "node_modules",
  ".git",
  ".svn",
  "@eaDir", // 群晖缩略图
  "#recycle",
  "$RECYCLE.BIN",
  "System Volume Information",
  ".Trash",
  ".Trashes",
  "lost+found",
]);

const SKIP_FILES = new Set(["thumbs.db", "desktop.ini", "filelist.txt", ".ds_store"]);

const MAX_FILES = 50000;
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

export function addRoot(
  db: DatabaseSync,
  input: { name?: string; path: string; kind?: string }
): RootRow {
  const abs = path.resolve(input.path);
  if (!fs.existsSync(abs)) throw new Error("PATH_NOT_FOUND");
  if (!fs.statSync(abs).isDirectory()) throw new Error("NOT_A_DIRECTORY");

  const id = "root_" + createHash("sha1").update(abs).digest("hex").slice(0, 12);
  const name = (input.name ?? path.basename(abs) ?? abs).slice(0, 60);
  const kind = input.kind === "nas" || input.kind === "docker" ? input.kind : "local";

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

function walk(root: string, onFile: (rel: string, abs: string) => void): { seen: number } {
  let seen = 0;

  const visit = (dir: string, relDir: string, depth: number): void => {
    if (seen >= MAX_FILES || depth > MAX_DEPTH) return;
    let ents: fs.Dirent[];
    try {
      ents = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return; // 权限不足 / 目录消失
    }
    for (const e of ents) {
      if (seen >= MAX_FILES) return;
      if (e.name.startsWith(".")) continue;

      const abs = path.join(dir, e.name);
      const rel = relDir ? relDir + "/" + e.name : e.name;

      if (e.isDirectory()) {
        if (SKIP_DIRS.has(e.name)) continue;
        visit(abs, rel, depth + 1);
      } else if (e.isFile()) {
        if (SKIP_FILES.has(e.name.toLowerCase())) continue;
        // 点读笔文件不收录
        if (e.name.toLowerCase().endsWith(".kes")) continue;
        seen++;
        onFile(rel, abs);
      }
    }
  };

  visit(root, "", 0);
  return { seen };
}

/** 扫描一个资源根：全量重建该根的索引（文件量级在几万内，全量最不容易出错） */
export function scanRoot(db: DatabaseSync, rootId: string): ScanResult {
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

  if (!fs.existsSync(root.path)) {
    result.error = "路径不存在（NAS 未挂载？）";
    return result;
  }

  const rows: Array<{
    id: string;
    rel: string;
    name: string;
    ext: string;
    kind: string;
    cat: string;
    level: string;
    size: number;
    mtime: number;
  }> = [];

  walk(root.path, (rel, abs) => {
    let size = 0;
    let mtime = 0;
    try {
      const st = fs.statSync(abs);
      size = st.size;
      mtime = Math.floor(st.mtimeMs);
    } catch {
      result.skipped++;
      return;
    }

    const base = rel.split("/").pop() ?? rel;
    const dot = base.lastIndexOf(".");
    const ext = dot > 0 ? base.slice(dot + 1).toLowerCase() : "";
    const name = dot > 0 ? base.slice(0, dot) : base;
    const { kind, cat, level } = classify(rel);

    rows.push({ id: stableResourceId(rootId, rel), rel, name, ext, kind, cat, level, size, mtime });
  });

  result.scanned = rows.length;

  const before = Number(
    (db.prepare("SELECT COUNT(*) AS n FROM resources WHERE root_id = ?").get(rootId) as { n: number }).n
  );

  db.exec("BEGIN");
  try {
    db.prepare("DELETE FROM resources WHERE root_id = ?").run(rootId);
    const ins = db.prepare(
      `INSERT INTO resources (id, root_id, rel_path, name, ext, kind, cat, level, size_bytes, mtime)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );
    for (const r of rows) {
      ins.run(r.id, rootId, r.rel, r.name, r.ext, r.kind, r.cat, r.level || null, r.size, r.mtime);
    }
    db.prepare(
      "UPDATE resource_roots SET last_scan_at = datetime('now','localtime'), file_count = ? WHERE id = ?"
    ).run(rows.length, rootId);
    db.exec("COMMIT");
  } catch (e) {
    db.exec("ROLLBACK");
    throw e;
  }

  result.added = Math.max(0, rows.length - before);
  result.removed = Math.max(0, before - rows.length);
  return result;
}

export function scanAllRoots(db: DatabaseSync): ScanResult[] {
  const roots = listRoots(db).filter((r) => r.enabled);
  return roots.map((r) => {
    try {
      return scanRoot(db, r.id);
    } catch (e) {
      return {
        rootId: r.id,
        rootName: r.name,
        scanned: 0,
        added: 0,
        removed: 0,
        skipped: 0,
        error: (e as Error).message,
      };
    }
  });
}

/* ---------------- 查询 ---------------- */

export interface ResourceQuery {
  rootId?: string | null;
  cat?: string | null;
  kind?: string | null;
  level?: string | null;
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
  roots: Array<{ id: string; name: string; path: string; files: number; last_scan_at: string | null }>;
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
    .prepare("SELECT id, name, path, file_count AS files, last_scan_at FROM resource_roots ORDER BY created_at")
    .all() as Array<{ id: string; name: string; path: string; files: number; last_scan_at: string | null }>;

  return { total, byKind, byCat, byLevel, roots };
}

/** 取一个资源对应的磁盘绝对路径（用于前端直接播放/打开） */
export function resolveResourceFile(
  db: DatabaseSync,
  resourceId: string
): { absPath: string; name: string; ext: string; mime: string } | null {
  const row = db
    .prepare(
      `SELECT r.rel_path, r.name, r.ext, ro.path AS root_path
         FROM resources r JOIN resource_roots ro ON ro.id = r.root_id
        WHERE r.id = ?`
    )
    .get(resourceId) as
    | { rel_path: string; name: string; ext: string; root_path: string }
    | undefined;
  if (!row) return null;

  let abs: string;
  try {
    abs = joinInsideRoot(row.root_path, row.rel_path);
  } catch {
    return null;
  }
  if (!fs.existsSync(abs)) return null;

  return {
    absPath: abs,
    name: row.name + (row.ext ? "." + row.ext : ""),
    ext: row.ext,
    mime: "",
  };
}
