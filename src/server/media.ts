import fs from "node:fs";
import path from "node:path";
import type { IncomingMessage, ServerResponse } from "node:http";
import { parseRange, contentRange, unsatisfiedRange } from "../shared/range.ts";
import { joinInsideRoot } from "../shared/paths.ts";

/**
 * 把数据库里的相对路径解析成磁盘绝对路径，并做三层防护：
 *   1) joinInsideRoot 拦绝对路径 / 盘符 / `..`
 *   2) realpath 拦符号链接逃逸
 *   3) 只允许普通文件
 * 返回 null 表示拒绝（调用方回 404，不泄露原因）
 */
export function resolveAssetPath(mediaRoot: string, relPath: string): string | null {
  let abs: string;
  try {
    abs = joinInsideRoot(mediaRoot, relPath);
  } catch {
    return null;
  }

  let real: string;
  try {
    real = fs.realpathSync(abs);
  } catch {
    return null;
  }

  let rootReal: string;
  try {
    rootReal = fs.realpathSync(mediaRoot);
  } catch {
    return null;
  }

  const prefix = rootReal.endsWith(path.sep) ? rootReal : rootReal + path.sep;
  if (real !== rootReal && !real.startsWith(prefix)) return null;

  try {
    if (!fs.statSync(real).isFile()) return null;
  } catch {
    return null;
  }

  return real;
}

function cacheControlFor(absPath: string): string {
  const lower = absPath.toLowerCase();
  // 入口 HTML 必须每次回源，否则改了代码用户还看旧页面
  if (lower.endsWith(".html") || lower.endsWith(".htm")) return "no-cache";
  // 带哈希的构建产物可以永久缓存
  if (lower.includes(path.sep + "assets" + path.sep)) return "public, max-age=31536000, immutable";
  return "private, max-age=3600";
}

/**
 * 按 Range 输出文件。支持 200 / 206 / 416 与 HEAD。
 * 视频拖动进度、音频续播、PDF 分段加载都依赖这里。
 */
export function streamFile(
  req: IncomingMessage,
  res: ServerResponse,
  absPath: string,
  mime: string
): void {
  const stat = fs.statSync(absPath);
  const size = stat.size;

  const base: Record<string, string> = {
    "Content-Type": mime,
    "Accept-Ranges": "bytes",
    "Cache-Control": cacheControlFor(absPath),
  };

  const range = parseRange(req.headers.range, size);

  if (range.type === "unsatisfiable") {
    res.writeHead(416, { ...base, "Content-Range": unsatisfiedRange(size) });
    res.end();
    return;
  }

  if (range.type === "full") {
    res.writeHead(200, { ...base, "Content-Length": String(size) });
    if (req.method === "HEAD") {
      res.end();
      return;
    }
    const stream = fs.createReadStream(absPath);
    stream.on("error", () => res.destroy());
    stream.pipe(res);
    return;
  }

  const { start, end } = range;
  res.writeHead(206, {
    ...base,
    "Content-Range": contentRange(start, end, size),
    "Content-Length": String(end - start + 1),
  });
  if (req.method === "HEAD") {
    res.end();
    return;
  }
  const stream = fs.createReadStream(absPath, { start, end });
  stream.on("error", () => res.destroy());
  stream.pipe(res);
}
