import fs from "node:fs";
import path from "node:path";
import type { DatabaseSync } from "node:sqlite";
import { extractCover } from "./pdfCover.ts";

/**
 * 书封面：从 PDF 的首页图里抠出来，按需生成并缓存。
 *
 * 2400 本书全部预生成要 300MB+，而且大部分级别根本不会看，
 * 所以做成「第一次请求时生成、之后走磁盘缓存」。
 */

export interface CoverResult {
  data: Buffer;
  contentType: string;
  cacheHit: boolean;
}

/** 内存缓存，避免频繁读盘（进程重启就清空，无所谓） */
const memCache = new Map<string, Buffer>();
const MEM_LIMIT = 200;

export function coverPath(dataDir: string, itemId: string): string {
  // itemId 只含字母数字下划线，做个兜底防路径穿越
  const safe = itemId.replace(/[^a-zA-Z0-9_-]/g, "_");
  return path.join(dataDir, "covers", safe + ".jpg");
}

/**
 * 取某个条目的封面。
 * 优先磁盘缓存 → 内存缓存 → 从 PDF 里抠。
 */
export function getCover(
  db: DatabaseSync,
  dataDir: string,
  mediaRoot: string,
  itemId: string,
  resolvePath: (mediaRoot: string, relPath: string) => string | null
): CoverResult | null {
  const cached = memCache.get(itemId);
  if (cached) return { data: cached, contentType: "image/jpeg", cacheHit: true };

  const file = coverPath(dataDir, itemId);
  try {
    const data = fs.readFileSync(file);
    memCache.set(itemId, data);
    if (memCache.size > MEM_LIMIT) memCache.delete(memCache.keys().next().value as string);
    return { data, contentType: "image/jpeg", cacheHit: true };
  } catch {
    /* 还没生成，往下走 */
  }

  // 找这本书的正文 PDF
  const row = db
    .prepare(
      `SELECT rel_path FROM assets
        WHERE item_id = ? AND role IN ('book', 'book_ds', 'book_alt') AND mime = 'application/pdf'
        ORDER BY CASE role WHEN 'book' THEN 0 WHEN 'book_ds' THEN 1 ELSE 2 END
        LIMIT 1`
    )
    .get(itemId) as { rel_path: string } | undefined;
  if (!row) return null;

  const abs = resolvePath(mediaRoot, row.rel_path);
  if (!abs) return null;

  let pdf: Buffer;
  try {
    pdf = fs.readFileSync(abs);
  } catch {
    return null;
  }

  const cover = extractCover(pdf);
  if (!cover) return null;

  try {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, cover.data);
  } catch {
    /* 写不进去也不影响这次返回 */
  }

  memCache.set(itemId, cover.data);
  if (memCache.size > MEM_LIMIT) memCache.delete(memCache.keys().next().value as string);

  return { data: cover.data, contentType: "image/jpeg", cacheHit: false };
}
