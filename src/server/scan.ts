import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import type { DatabaseSync } from "node:sqlite";
import { parseFile, groupDrafts, seriesNameOf } from "../shared/parse.ts";
import type { DraftItem } from "../shared/types.ts";
import { mimeOf } from "../shared/paths.ts";

/** 遍历时跳过的目录（NAS 常见系统目录 + 版本库） */
const SKIP_DIRS = new Set([
  "node_modules",
  ".git",
  ".npm-cache",
  "@eaDir", // 群晖缩略图
  "#recycle",
  "$RECYCLE.BIN",
  "System Volume Information",
  "data",
]);

export function collectFiles(root: string, limit = 20000): string[] {
  const out: string[] = [];

  const walk = (dir: string): void => {
    if (out.length >= limit) return;
    let ents: fs.Dirent[];
    try {
      ents = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return; // 权限不足或已删除，跳过
    }
    for (const e of ents) {
      if (out.length >= limit) return;
      if (e.name.startsWith(".")) continue;
      const full = path.join(dir, e.name);
      if (e.isDirectory()) {
        if (SKIP_DIRS.has(e.name)) continue;
        walk(full);
      } else if (e.isFile()) {
        out.push(path.relative(root, full).replace(/\\/g, "/"));
      }
    }
  };

  walk(root);
  return out;
}

/** 扫描目录 → 草稿条目（不写库） */
export function scanDir(root: string, limit?: number): DraftItem[] {
  const parsed = collectFiles(root, limit)
    .map((rel) => parseFile(rel))
    .filter((x): x is NonNullable<typeof x> => x !== null);

  const drafts = groupDrafts(parsed);

  for (const d of drafts) {
    for (const f of d.files) {
      try {
        f.sizeBytes = fs.statSync(path.join(root, f.relPath)).size;
      } catch {
        f.sizeBytes = 0;
      }
    }
  }

  return drafts;
}

/** 稳定 ID：同一套书重复扫描得到同一个 id，保证幂等 */
export function stableId(prefix: string, key: string): string {
  const h = createHash("sha1").update(key).digest("hex").slice(0, 12);
  return prefix + "_" + h;
}

export interface CommitResult {
  series: number;
  items: number;
  assets: number;
}

/**
 * 草稿入库。可重复执行：
 *   - series / items / assets 都按稳定 id UPSERT
 *   - 同一条目的同名文件不会重复插入
 */
export function commitDrafts(db: DatabaseSync, drafts: DraftItem[]): CommitResult {
  const seriesStmt = db.prepare(
    `INSERT INTO series (id, name, kind) VALUES (?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET name = excluded.name`
  );
  const itemStmt = db.prepare(
    `INSERT INTO items (id, series_id, title, seq, kind, level) VALUES (?, ?, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET
       title = excluded.title,
       series_id = excluded.series_id,
       seq = excluded.seq,
       kind = excluded.kind,
       level = excluded.level`
  );
  const assetStmt = db.prepare(
    `INSERT INTO assets (id, item_id, rel_path, mime, size_bytes, role) VALUES (?, ?, ?, ?, ?, ?)
     ON CONFLICT(item_id, rel_path) DO UPDATE SET
       mime = excluded.mime,
       size_bytes = excluded.size_bytes,
       role = excluded.role`
  );

  const counts: CommitResult = { series: 0, items: 0, assets: 0 };
  const seenSeries = new Set<string>();

  db.exec("BEGIN");
  try {
    for (const d of drafts) {
      const seriesId = stableId("ser", d.seriesKey);
      if (!seenSeries.has(seriesId)) {
        seriesStmt.run(seriesId, seriesNameOf(d.seriesKey), "分级读物");
        seenSeries.add(seriesId);
        counts.series++;
      }

      const itemId = stableId("it", d.seriesKey + "|" + d.title + "|" + (d.level ?? ""));
      itemStmt.run(itemId, seriesId, d.title, d.seq, d.kind, d.level);
      counts.items++;

      for (const f of d.files) {
        const assetId = stableId("as", f.relPath);
        assetStmt.run(assetId, itemId, f.relPath, mimeOf(f.ext), f.sizeBytes, f.role);
        counts.assets++;
      }
    }
    db.exec("COMMIT");
  } catch (e) {
    db.exec("ROLLBACK");
    throw e;
  }

  return counts;
}
