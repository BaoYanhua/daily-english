/**
 * HTTP Range 解析（纯函数，无 I/O）
 *
 * 只为满足「视频拖动进度 / 音频续播 / PDF 分段加载」。
 * 语义按 RFC 7233：
 *   - 没有 Range 头        → 200 全量
 *   - 语法非法 / 多段      → 忽略，回 200 全量（规范允许）
 *   - 合法但越界           → 416
 */

export type RangeResult =
  | { type: "full" }
  | { type: "partial"; start: number; end: number }
  | { type: "unsatisfiable" };

export function parseRange(header: string | null | undefined, size: number): RangeResult {
  if (header == null) return { type: "full" };
  const raw = String(header).trim();
  if (!raw) return { type: "full" };

  // 多段 Range 不支持，直接回全量（比返回错误更兼容）
  if (raw.includes(",")) return { type: "full" };

  const m = /^bytes=(\d*)-(\d*)$/i.exec(raw);
  if (!m) return { type: "full" }; // 语法非法：按规范忽略

  if (size <= 0) return { type: "unsatisfiable" };

  const startRaw = m[1];
  const endRaw = m[2];

  // "bytes=-" 两个都空，无意义
  if (startRaw === "" && endRaw === "") return { type: "full" };

  // 后缀范围 "bytes=-500"：最后 500 字节
  if (startRaw === "") {
    const suffix = Number(endRaw);
    if (!Number.isFinite(suffix) || suffix <= 0) return { type: "unsatisfiable" };
    return { type: "partial", start: Math.max(0, size - suffix), end: size - 1 };
  }

  const start = Number(startRaw);
  if (!Number.isFinite(start)) return { type: "full" };
  if (start >= size) return { type: "unsatisfiable" }; // 起点越界

  // "bytes=100-"：从 100 到末尾
  if (endRaw === "") {
    return { type: "partial", start, end: size - 1 };
  }

  const parsedEnd = Number(endRaw);
  if (!Number.isFinite(parsedEnd)) return { type: "full" };
  if (parsedEnd < start) return { type: "unsatisfiable" };

  return { type: "partial", start, end: Math.min(parsedEnd, size - 1) };
}

/** 生成 Content-Range 头，如 "bytes 0-99/1000" */
export function contentRange(start: number, end: number, size: number): string {
  return `bytes ${start}-${end}/${size}`;
}

/** 生成 416 用的 Content-Range，如 "bytes * /1000" */
export function unsatisfiedRange(size: number): string {
  return `bytes */${size}`;
}

/** 本次响应的字节数 */
export function rangeSize(r: RangeResult, totalSize: number): number {
  if (r.type === "partial") return r.end - r.start + 1;
  if (r.type === "full") return totalSize;
  return 0;
}
