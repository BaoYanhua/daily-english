import { createHash } from "node:crypto";
import type { DatabaseSync } from "node:sqlite";
import type { WebDavClient } from "./webdav.ts";

/**
 * 牛津树（口袋学堂录播课）导入。
 *
 * NAS 上的结构是：
 *   牛津树/我的资源/牛津树3阶【口袋学堂】/164【正课】The Duck Race【口袋学堂】.mp4
 *   牛津树/我的资源/牛津树3阶【口袋学堂】/166【磨耳朵】The Duck Race【口袋学堂】.mp4
 *
 * 同一本书会有「正课」和「磨耳朵」两个视频。这里按书名聚合成一本书，
 * 两个视频作为这本书的两种载体。
 *
 * 视频有 52GB，不下载到本地：assets.source='webdav'，
 * rel_path 存极空间上的绝对路径，播放时由后端流式代理。
 */

export interface OrtAsset {
  remotePath: string;
  role: "video" | "shadow" | "audio";
  roleLabel: string;
  file: string;
  ext: string;
  size: number;
  /** 分集号：(1)(2)(3) 这样的章节编号 */
  part?: number | null;
}

export interface OrtBook {
  title: string;
  level: string;
  dir: string;
  assets: OrtAsset[];
}

const ROLE_MAP: Record<string, { role: OrtAsset["role"]; label: string }> = {
  正课: { role: "video", label: "正课" },
  磨耳朵: { role: "shadow", label: "磨耳朵" },
  跟读: { role: "audio", label: "跟读" },
};

/**
 * 从视频文件名解析出「角色 / 书名 / 分集号」。
 *
 * 实际见到的命名有四种组合：
 *   164【正课】The Duck Race【口袋学堂】.mp4
 *   01【正课】Look at Me-双语讲解【口袋学堂】.mp4
 *   392【正课】The Magic Key (1) 双语讲解【口袋学堂】.mp4
 *   395【磨耳朵】The Magic Key (1) 【口袋学堂】.mp4
 *   639【磨耳朵】Red Planet (1) 绘本有声剧【口袋学堂】.mp4
 *
 * 所以需要去掉两类后缀（双语讲解 / 绘本有声剧）和末尾的分集编号，
 * 同一本书的多个分集才能聚到一起。
 */
export function parseOrtFile(
  file: string
): { role: OrtAsset["role"]; roleLabel: string; title: string; part: number | null } | null {
  const ext = (file.split(".").pop() ?? "").toLowerCase();
  if (!["mp4", "m4v", "mkv", "avi", "mov", "mp3", "m4a", "wav"].includes(ext)) return null;

  const m = /【(正课|磨耳朵|跟读)】/.exec(file);
  if (!m) return null;
  const mapped = ROLE_MAP[m[1]];
  if (!mapped) return null;

  let s = file
    .slice(m.index + m[0].length)
    .replace(/【[^】]*】/g, "")
    .replace(/\.\w+$/, "")
    .trim();

  // 去掉角色后缀
  s = s.replace(/[-_－—\s]*(双语讲解|绘本有声剧)[\s_]*$/, "").trim();

  // 末尾的分集编号 (1) / （2）
  let part: number | null = null;
  const partM = /[(（](\d+)[)）]\s*$/.exec(s);
  if (partM) {
    part = Number(partM[1]);
    s = s.slice(0, partM.index).trim();
  }

  const title = s.replace(/[_]+/g, " ").replace(/\s+/g, " ").trim();
  if (!title) return null;

  return {
    role: mapped.role,
    roleLabel: part ? mapped.label + " " + part : mapped.label,
    title,
    part,
  };
}

/** 从 "牛津树3阶【口袋学堂】" 解析级别 */
export function parseOrtLevel(dirName: string): string | null {
  const m = /牛津树\s*(\d+)(\+\s*至\s*(\d+))?阶/.exec(dirName);
  if (!m) return null;
  if (m[3]) return "ORT " + m[1] + "+至" + m[3];
  return "ORT " + m[1];
}

/** 扫描极空间上的牛津树目录，聚合成书目 */
export async function scanOrtFromNas(client: WebDavClient, rootPath: string): Promise<OrtBook[]> {
  const top = "/" + String(rootPath).replace(/^\/+/, "");
  const levelDirs = (await client.propfind(top, 1)).filter((e) => e.isDir);

  const books: OrtBook[] = [];

  for (const dir of levelDirs) {
    const level = parseOrtLevel(dir.name);
    if (!level) continue; // 「课程配套资料」这种不带阶数的目录先跳过

    const entries = await client.propfind(dir.path, 1);
    const byTitle = new Map<string, OrtBook>();

    for (const e of entries) {
      if (e.isDir) continue;
      const parsed = parseOrtFile(e.name);
      if (!parsed) continue;

      const key = parsed.title.toLowerCase();
      let book = byTitle.get(key);
      if (!book) {
        book = { title: parsed.title, level, dir: dir.path, assets: [] };
        byTitle.set(key, book);
      }
      const ext = (e.name.split(".").pop() ?? "").toLowerCase();
      book.assets.push({
        remotePath: e.path,
        role: parsed.role,
        roleLabel: parsed.roleLabel,
        file: e.name,
        ext,
        size: e.size,
        part: parsed.part,
      });
    }

    // 排序：正课在前，同一角色按分集号
    const order: Record<string, number> = { video: 0, shadow: 1, audio: 2 };
    for (const b of byTitle.values()) {
      b.assets.sort(
        (x, y) =>
          (order[x.role] ?? 9) - (order[y.role] ?? 9) ||
          (x.part ?? 0) - (y.part ?? 0) ||
          x.file.localeCompare(y.file)
      );
      books.push(b);
    }
  }

  books.sort((a, b) => a.level.localeCompare(b.level, undefined, { numeric: true }) || a.title.localeCompare(b.title));
  return books;
}

function stableId(prefix: string, key: string): string {
  return prefix + "_" + createHash("sha1").update(key).digest("hex").slice(0, 14);
}

export interface OrtImportResult {
  series: number;
  items: number;
  assets: number;
  books: number;
}

/** 入库：series + 每本书一个 item + 每个视频一个远程载体 */
export function importOrtBooks(
  db: DatabaseSync,
  books: OrtBook[],
  childId?: string | null
): OrtImportResult {
  const result: OrtImportResult = { series: 0, items: 0, assets: 0, books: 0 };

  const seriesId = stableId("ser", "ort");
  db.prepare(
    `INSERT INTO series (id, name, kind) VALUES (?, '牛津树', '分级读物')
     ON CONFLICT(id) DO UPDATE SET name = excluded.name`
  ).run(seriesId);
  result.series = 1;

  const insItem = db.prepare(
    `INSERT INTO items (id, series_id, title, seq, kind, level) VALUES (?, ?, ?, ?, 'book', ?)
     ON CONFLICT(id) DO UPDATE SET title = excluded.title, level = excluded.level, series_id = excluded.series_id`
  );
  const insAsset = db.prepare(
    `INSERT INTO assets (id, item_id, rel_path, mime, size_bytes, role, source)
     VALUES (?, ?, ?, ?, ?, ?, 'webdav')
     ON CONFLICT(item_id, rel_path) DO UPDATE SET
       size_bytes = excluded.size_bytes, role = excluded.role, source = excluded.source`
  );
  const bookStmt = childId
    ? db.prepare(
        `INSERT INTO books (id, child_id, title, level, item_id, target_reads)
         SELECT ?, ?, ?, ?, ?, 2
         WHERE NOT EXISTS (SELECT 1 FROM books WHERE child_id = ? AND item_id = ?)`
      )
    : null;

  db.exec("BEGIN");
  try {
    let seq = 0;
    for (const b of books) {
      seq++;
      const itemId = stableId("it", "ort:" + b.level + ":" + b.title.toLowerCase());
      insItem.run(itemId, seriesId, b.title, seq, b.level);
      result.items++;

      for (const a of b.assets) {
        const mime =
          a.ext === "mp4" || a.ext === "m4v" || a.ext === "mov"
            ? "video/mp4"
            : a.ext === "mp3" || a.ext === "m4a"
            ? "audio/mpeg"
            : "application/octet-stream";
        insAsset.run(stableId("as", a.remotePath), itemId, a.remotePath, mime, a.size, a.role);
        result.assets++;
      }

      if (bookStmt && childId) {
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
