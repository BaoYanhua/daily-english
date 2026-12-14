import fs from "node:fs";
import type { DatabaseSync } from "node:sqlite";

/**
 * 逐句跟读。
 *
 * RAZ 的配套音频是「整本一个 mp3」，没有逐句切分。
 * 但 RAZ 的书结构很规整：一页一句话，页数 ≈ 句数。
 * 所以按「页数」把音频时长等分，每一份对应一页（一句），
 * 就能做「翻一页、听一句、跟读一句」的练习。
 *
 * 这不是精确的句子边界，但对 RAZ 这种每页一句的读物足够用，
 * 而且完全不需要额外的音频处理。
 */

export interface ReadAlongPayload {
  itemId: string;
  title: string;
  /** 页码（从 1 开始） */
  pages: number;
  pdfAssetId: string | null;
  audioAssetId: string | null;
  /** 每页的音频时间段（按等分估算，单位秒；时长要前端拿到音频后才能确定比例） */
  segments: Array<{ page: number; from: number; to: number }>;
  /** 音频总时长未知时前端按比例算，这里给个标记 */
  durationKnown: boolean;
}

/** 数 PDF 有多少页（直接扫 /Type /Page，加密 PDF 的页面字典也是明文） */
export function countPdfPages(buf: Buffer): number {
  const text = buf.toString("latin1");
  const matches = text.match(/\/Type\s*\/Page(?![s])/g);
  return matches ? matches.length : 0;
}

export function buildReadAlong(
  db: DatabaseSync,
  mediaRoot: string,
  itemId: string,
  resolvePath: (mediaRoot: string, relPath: string) => string | null
): ReadAlongPayload | null {
  const item = db.prepare("SELECT id, title FROM items WHERE id = ?").get(itemId) as
    | { id: string; title: string }
    | undefined;
  if (!item) return null;

  const assets = db
    .prepare(
      `SELECT id, rel_path, role, mime FROM assets WHERE item_id = ?
        ORDER BY CASE role WHEN 'book' THEN 0 WHEN 'audio' THEN 1 WHEN 'book_ds' THEN 2 ELSE 3 END`
    )
    .all(itemId) as Array<{ id: string; rel_path: string; role: string; mime: string }>;

  const pdf = assets.find((a) => a.mime === "application/pdf" && a.role === "book")
    ?? assets.find((a) => a.mime === "application/pdf");
  const audio = assets.find((a) => a.mime.startsWith("audio/"));

  let pages = 0;
  if (pdf) {
    const abs = resolvePath(mediaRoot, pdf.rel_path);
    if (abs) {
      try {
        pages = countPdfPages(fs.readFileSync(abs));
      } catch {
        pages = 0;
      }
    }
  }

  // 没有页数就退化成「一句话」——前端仍然可以整本播放
  const n = Math.max(1, pages);

  return {
    itemId: item.id,
    title: item.title,
    pages: n,
    pdfAssetId: pdf?.id ?? null,
    audioAssetId: audio?.id ?? null,
    segments: Array.from({ length: n }, (_, i) => ({
      page: i + 1,
      // 等分比例，前端拿到真实 duration 后换算成秒
      from: i / n,
      to: (i + 1) / n,
    })),
    durationKnown: false,
  };
}
