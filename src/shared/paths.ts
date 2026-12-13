/**
 * 路径安全（纯字符串运算，可单测）
 *
 * 媒体文件名来自数据库，但数据库里的值最终来自扫描器。
 * 只要有一条脏数据（如 "../../../etc/passwd"），静态服务就会变成任意文件读取。
 * 所以这里做两层防御：
 *   1) isSafeRelPath：拒绝绝对路径、盘符、`..`、NUL
 *   2) joinInsideRoot：resolve 之后再校验前缀，兜住一切边角情况
 * 第三层（符号链接）在 media.ts 里用 realpath 处理。
 */
import path from "node:path";

export function isSafeRelPath(rel: string): boolean {
  if (!rel) return false;
  if (rel.includes("\0")) return false;
  const p = rel.replace(/\\/g, "/");
  if (p.startsWith("/")) return false; // 绝对路径
  if (/^[A-Za-z]:/.test(p)) return false; // Windows 盘符
  return !p.split("/").some((seg) => seg === ".."); // 目录穿越
}

export function joinInsideRoot(root: string, rel: string): string {
  if (!isSafeRelPath(rel)) throw new Error("UNSAFE_PATH");
  const rootAbs = path.resolve(root);
  const abs = path.resolve(rootAbs, rel.replace(/\\/g, "/"));
  const prefix = rootAbs.endsWith(path.sep) ? rootAbs : rootAbs + path.sep;
  if (abs !== rootAbs && !abs.startsWith(prefix)) throw new Error("OUTSIDE_ROOT");
  return abs;
}

/**
 * 由扩展名推断 MIME。
 *
 * 注意：网页资源（html/js/css）必须映射正确，否则浏览器会拒绝执行 ——
 * 模块脚本对 MIME 是严格校验的，返回 application/octet-stream 会直接白屏。
 */
export function mimeOf(extOrName: string): string {
  const s = extOrName.toLowerCase();
  const ext = s.includes(".") ? s.slice(s.lastIndexOf(".") + 1) : s;
  switch (ext) {
    /* --- 网页资源 --- */
    case "html":
    case "htm":
      return "text/html; charset=utf-8";
    case "js":
    case "mjs":
      return "text/javascript; charset=utf-8";
    case "css":
      return "text/css; charset=utf-8";
    case "json":
      return "application/json; charset=utf-8";
    case "map":
      return "application/json; charset=utf-8";
    case "txt":
      return "text/plain; charset=utf-8";
    case "svg":
      return "image/svg+xml";
    case "ico":
      return "image/x-icon";
    case "woff2":
      return "font/woff2";
    case "woff":
      return "font/woff";

    /* --- 媒体 --- */
    case "mp4":
    case "m4v":
      return "video/mp4";
    case "webm":
      return "video/webm";
    case "mp3":
      return "audio/mpeg";
    case "m4a":
      return "audio/mp4";
    case "wav":
      return "audio/wav";
    case "ogg":
      return "audio/ogg";
    case "pdf":
      return "application/pdf";
    case "jpg":
    case "jpeg":
      return "image/jpeg";
    case "png":
      return "image/png";
    case "webp":
      return "image/webp";

    default:
      return "application/octet-stream";
  }
}

/** 是否需要按流式返回（大文件） */
export function isStreamableMime(mime: string): boolean {
  return mime.startsWith("video/") || mime.startsWith("audio/") || mime === "application/pdf";
}
