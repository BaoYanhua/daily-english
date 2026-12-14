import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import type { DatabaseSync } from "node:sqlite";

/**
 * RAZ 资源包导入器。
 *
 * 一个 RAZ 包里，每本书对应的文件夹中有 5~8 个文件，分别承担不同教学功能：
 *
 *   raz_laa66_citystreet_clr.pdf        彩色绘本正文      → book
 *   raz_laa66_citystreet_clr_ds.pdf     双面打印版        → book_ds
 *   raz_laa66_citystreet_lblp.pdf       Lesson Plan 教案  → plan
 *   raz_laa66_citystreet_lp.pdf         教案（另一种命名）→ plan
 *   raz_laa66_citystreet_wksh.pdf       Worksheet 练习页  → worksheet
 *   raz_laa66wb_citystreet.pdf          Workbook 练习册   → workbook
 *   raz_laa66_citystreet.kes            点读笔文件        → point
 *   City Street.pdf / raz_laa66_mom.pdf 其他版本          → book_alt
 *
 * 测评专用目录里还有：
 *   *_lvl_aa_passage.pdf                测评短文          → passage
 *   *_lvl_aa_running_record.pdf         跑读记录表        → record
 */

/** 展示顺序：正文在前 */
export const MATERIAL_ROLES = [
  "book",
  "book_ds",
  "book_alt",
  "worksheet",
  "workbook",
  "plan",
  "passage",
  "record",
] as const;

export type MaterialRole = (typeof MATERIAL_ROLES)[number];

export const ROLE_LABEL: Record<string, string> = {
  book: "绘本正文",
  book_ds: "双面打印版",
  book_alt: "其他版本",
  worksheet: "练习页",
  workbook: "练习册",
  plan: "教案",
  passage: "测评短文",
  record: "跑读记录",
};

/** 按文件名判断载体角色 */
export function roleOf(file: string): MaterialRole | null {
  const f = file.toLowerCase();

  // 点读笔文件（.kes）不录入：电脑打不开，也没有展示价值
  if (f.endsWith(".kes")) return null;
  if (!f.endsWith(".pdf")) return null;

  if (f.includes("_running_record")) return "record";
  if (f.includes("_passage")) return "passage";
  if (f.includes("_lblp") || /_lp\.pdf$/.test(f)) return "plan";
  if (f.includes("_wksh")) return "worksheet";
  if (f.includes("wb_") || f.includes("_wb")) return "workbook";
  if (f.includes("_clr_ds")) return "book_ds";
  if (f.includes("_clr")) return "book";
  if (f.includes("_ds")) return "book_ds";
  if (f.includes("_arr")) return "record";

  // 没后缀的：纯书名.pdf 或 raz_编号_书名.pdf
  return "book_alt";
}

/** 双面版与正文内容重复，不单独作为阅读入口（但保留文件供打印） */
function isDuplicate(file: string): boolean {
  return false;
}

/** 标题美化：全大写的转成首字母大写 */
export function prettyTitle(raw: string): string {
  const t = raw.replace(/[_-]+/g, " ").replace(/\s+/g, " ").trim();
  if (!t) return raw;
  if (t === t.toUpperCase()) {
    return t
      .toLowerCase()
      .split(" ")
      .map((w) => (w ? w[0].toUpperCase() + w.slice(1) : w))
      .join(" ");
  }
  return t;
}

function stableId(prefix: string, key: string): string {
  return prefix + "_" + createHash("sha1").update(key).digest("hex").slice(0, 14);
}

/** 找到所有「一本书的文件夹」：目录里存在 pdf 或 kes 即为书，不再往下钻 */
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

    const hasBookFile = ents.some((e) => e.isFile() && /\.(pdf|kes)$/i.test(e.name));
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

export interface RazAsset {
  rel: string;
  role: MaterialRole;
  ext: string;
  file: string;
  size: number;
}

export interface RazBook {
  /** 相对 MEDIA_ROOT 的目录 */
  relDir: string;
  title: string;
  level: string;
  /** 所属分组：books（普通绘本）/ benchmark（基准测评）/ passages（测评短文） */
  group: string;
  assets: RazAsset[];
}

function groupOf(relDir: string): string {
  const d = relDir.toLowerCase();
  if (d.includes("benchmark passages")) return "passages";
  if (d.includes("benchmark")) return "benchmark";
  return "books";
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
      if (/\.(cfg|tmp)$/i.test(e.name)) continue;
      if (/\.baiduyun\./i.test(e.name)) continue;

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
        file: e.name,
        size,
      });
    }

    if (!assets.length) continue;
    assets.sort(
      (a, b) =>
        MATERIAL_ROLES.indexOf(a.role as MaterialRole) - MATERIAL_ROLES.indexOf(b.role as MaterialRole) ||
        a.file.localeCompare(b.file)
    );

    const relDir = path.relative(mediaRoot, dir).replace(/\\/g, "/");
    books.push({
      relDir,
      title: prettyTitle(path.basename(dir)),
      level,
      group: groupOf(relDir),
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
  books: number;
  byRole: Record<string, number>;
}

/** 入库：series 一个，每本书一个 item，每个文件一个 asset */
export function importRazBooks(
  db: DatabaseSync,
  seriesKey: string,
  seriesName: string,
  books: RazBook[],
  childId?: string | null
): RazImportResult {
  const result: RazImportResult = { series: 0, items: 0, assets: 0, books: 0, byRole: {} };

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

  const bookStmt = childId
    ? db.prepare(
        `INSERT INTO books (id, child_id, title, level, item_id, target_reads)
         SELECT ?, ?, ?, ?, ?, 3
         WHERE NOT EXISTS (SELECT 1 FROM books WHERE child_id = ? AND item_id = ?)`
      )
    : null;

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
        result.byRole[a.role] = (result.byRole[a.role] ?? 0) + 1;
      }

      // 只有绘本正文（group=books）才进书架，测评材料不进
      if (bookStmt && childId && b.group === "books") {
        bookStmt.run("bk_" + itemId, childId, b.title, b.level, itemId, childId, itemId);
        result.books++;
      }
    }
    db.exec("COMMIT");
  } catch (e) {
    db.exec("ROLLBACK");
    throw e;
  }

  return result;
}
