import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import type { DatabaseSync } from "node:sqlite";

/**
 * RAZ 资源包导入器。
 *
 * RAZ 官方资源包的结构是「一本书一个文件夹」，里面是同一本书的多种文件：
 *   raz_laa87_animalsnap.kes        点读笔文件（浏览器打不开）
 *   raz_laa87_animalsnap_clr.pdf    彩色书（正文）
 *   raz_laa87_animalsnap_clr_ds.pdf 双面版（与上面内容相同，跳过）
 *   raz_laa87_animalsnap_lblp.pdf   教案
 *   raz_laa87_animalsnap_wksh.pdf   练习页
 *   raz_laa87wb_animalsnap.pdf      练习册
 *
 * 通用扫描器会把 562 个 PDF 当成 562 个独立文件，
 * 这里按「一本书 = 一个 item + N 个载体」正确归并。
 */

const ROLE_ORDER = ["pdf", "audio", "video", "plan", "worksheet", "workbook", "point"];

export interface RazAsset {
  rel: string;
  role: string;
  ext: string;
  size: number;
}

export interface RazBook {
  /** 相对 MEDIA_ROOT 的目录 */
  relDir: string;
  title: string;
  level: string;
  assets: RazAsset[];
}

/** 从文件名判断载体角色 */
function roleOf(file: string): string | null {
  const f = file.toLowerCase();
  if (f.endsWith(".kes")) return "point";
  if (!f.endsWith(".pdf")) return null;
  if (f.includes("_lblp")) return "plan";
  if (f.includes("_wksh")) return "worksheet";
  if (f.includes("wb_") || f.includes("_wb")) return "workbook";
  return "pdf";
}

/** 双面版与正文内容重复，跳过 */
function isDuplicate(file: string): boolean {
  const f = file.toLowerCase();
  return f.includes("_clr_ds") || f.includes("_ds.pdf");
}

/** 标题美化：全大写的转成首字母大写 */
export function prettyTitle(raw: string): string {
  const t = raw.replace(/[_]+/g, " ").trim();
  if (!t) return raw;
  if (t === t.toUpperCase()) {
    return t
      .toLowerCase()
      .split(/\s+/)
      .map((w) => (w ? w[0].toUpperCase() + w.slice(1) : w))
      .join(" ");
  }
  return t;
}

function stableId(prefix: string, key: string): string {
  return prefix + "_" + createHash("sha1").update(key).digest("hex").slice(0, 14);
}

/** 递归找出所有「书目录」：目录里存在 pdf 或 kes 文件即为书，不再往下钻 */
function findBookDirs(root: string): string[] {
  const out: string[] = [];

  const visit = (dir: string, depth: number): void => {
    if (depth > 6) return;
    let ents: fs.Dirent[];
    try {
      ents = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }

    const hasBookFile = ents.some(
      (e) => e.isFile() && /\.(pdf|kes)$/i.test(e.name)
    );
    if (hasBookFile) {
      out.push(dir);
      return;
    }

    for (const e of ents) {
      if (e.isDirectory() && !e.name.startsWith(".")) visit(path.join(dir, e.name), depth + 1);
    }
  };

  visit(root, 0);
  return out;
}

export function scanRazPack(packRoot: string, mediaRoot: string, level: string): RazBook[] {
  const dirs = findBookDirs(packRoot);
  const books: RazBook[] = [];

  for (const dir of dirs) {
    let ents: fs.Dirent[];
    try {
      ents = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      continue;
    }

    const assets: RazAsset[] = [];
    for (const e of ents) {
      if (!e.isFile()) continue;
      if (isDuplicate(e.name)) continue;
      const role = roleOf(e.name);
      if (!role) continue;

      const abs = path.join(dir, e.name);
      let size = 0;
      try {
        size = fs.statSync(abs).size;
      } catch {
        /* 忽略 */
      }
      assets.push({
        rel: path.relative(mediaRoot, abs).replace(/\\/g, "/"),
        role,
        ext: path.extname(e.name).slice(1).toLowerCase(),
        size,
      });
    }

    if (!assets.length) continue;
    assets.sort((a, b) => ROLE_ORDER.indexOf(a.role) - ROLE_ORDER.indexOf(b.role));

    books.push({
      relDir: path.relative(mediaRoot, dir).replace(/\\/g, "/"),
      title: prettyTitle(path.basename(dir)),
      level,
      assets,
    });
  }

  books.sort((a, b) => a.title.localeCompare(b.title));
  return books;
}

export interface RazImportResult {
  series: number;
  items: number;
  assets: number;
  skipped: number;
}

/** 入库：series 一个，每本书一个 item，每个文件一个 asset */
export function importRazBooks(
  db: DatabaseSync,
  seriesKey: string,
  seriesName: string,
  books: RazBook[],
  childId?: string | null
): RazImportResult {
  const result: RazImportResult = { series: 0, items: 0, assets: 0, skipped: 0 };
  const bookStmt = childId
    ? db.prepare(
        `INSERT INTO books (id, child_id, title, level, item_id, target_reads)
         SELECT ?, ?, ?, ?, ?, 3
         WHERE NOT EXISTS (SELECT 1 FROM books WHERE child_id = ? AND title = ?)`
      )
    : null;

  const seriesId = stableId("ser", seriesKey);
  const insSeries = db.prepare(
    `INSERT INTO series (id, name, kind) VALUES (?, ?, '分级读物')
     ON CONFLICT(id) DO UPDATE SET name = excluded.name`
  );
  const insItem = db.prepare(
    `INSERT INTO items (id, series_id, title, seq, kind, level) VALUES (?, ?, ?, ?, 'book', ?)
     ON CONFLICT(id) DO UPDATE SET title = excluded.title, level = excluded.level, series_id = excluded.series_id`
  );
  const insAsset = db.prepare(
    `INSERT INTO assets (id, item_id, rel_path, mime, size_bytes, role) VALUES (?, ?, ?, ?, ?, ?)
     ON CONFLICT(item_id, rel_path) DO UPDATE SET
       size_bytes = excluded.size_bytes, role = excluded.role, mime = excluded.mime`
  );

  db.exec("BEGIN");
  try {
    insSeries.run(seriesId, seriesName);
    result.series = 1;

    let seq = 0;
    for (const b of books) {
      seq++;
      const itemId = stableId("it", b.relDir);
      insItem.run(itemId, seriesId, b.title, seq, b.level);
      result.items++;

      for (const a of b.assets) {
        const mime = a.ext === "pdf" ? "application/pdf" : "application/octet-stream";
        insAsset.run(stableId("as", a.rel), itemId, a.rel, mime, a.size, a.role);
        result.assets++;
      }

      // 同时进书架，这样「我的书架」立刻能看到并可点开阅读
      if (bookStmt && childId) {
        bookStmt.run("bk_" + itemId, childId, b.title, b.level, itemId, childId, b.title);
      }
    }
    db.exec("COMMIT");
  } catch (e) {
    db.exec("ROLLBACK");
    throw e;
  }

  return result;
}
