import fs from "node:fs";
import path from "node:path";
import http from "node:http";
import https from "node:https";
import { URL } from "node:url";

/**
 * 极简 WebDAV 客户端（零依赖）。
 *
 * 只实现我们需要的三件事：
 *   propfind  列目录（Depth: 1）
 *   stat      取单个文件/目录信息（Depth: 0）
 *   get       读取文件（支持 Range 透传，用于视频音频拖动）
 *
 * 认证用 Basic Auth。凭据存在 data/nas.json，不进数据库、不进备份、不进仓库。
 */

export interface NasConfig {
  url: string;
  username: string;
  password: string;
  /**
   * 账号下的资料根目录（WebDAV 远程路径，如 "/<账号>/英语资料"）。
   * 属于「跟账号绑定」的私有信息 → 只写在 data/nas.json（不入库），脚本都从这里读。
   */
  root?: string;
}

export interface DavEntry {
  name: string;
  path: string; // 远程绝对路径，以 / 开头
  isDir: boolean;
  size: number;
  mtime: number | null;
}

const PROPFIND_BODY = `<?xml version="1.0" encoding="utf-8"?>
<D:propfind xmlns:D="DAV:">
  <D:prop>
    <D:displayname/>
    <D:getcontentlength/>
    <D:getlastmodified/>
    <D:resourcetype/>
  </D:prop>
</D:propfind>`;

/** 读取 data/nas.json；不存在或格式不对返回 null */
export function loadNasConfig(dataDir: string): { config: NasConfig | null; error?: string } {
  const file = path.join(dataDir, "nas.json");
  if (!fs.existsSync(file)) {
    return { config: null, error: "还没有配置文件 data/nas.json" };
  }
  try {
    const raw = JSON.parse(fs.readFileSync(file, "utf8")) as Partial<NasConfig>;
    if (!raw.url || !raw.username || !raw.password) {
      return { config: null, error: "nas.json 缺少 url / username / password" };
    }
    const root = typeof raw.root === "string" && raw.root.trim() ? raw.root.trim().replace(/\/+$/, "") : undefined;
    return {
      config: {
        url: raw.url.replace(/\/+$/, ""),
        username: raw.username,
        password: raw.password,
        ...(root ? { root } : {}),
      },
    };
  } catch (e) {
    return { config: null, error: "nas.json 解析失败：" + (e as Error).message };
  }
}

/** 把远程路径按段编码，避免中文和空格出问题 */
function encodePath(remotePath: string): string {
  const clean = "/" + String(remotePath || "/").replace(/^\/+/, "");
  return clean
    .split("/")
    .map((seg) => (seg === "" ? "" : encodeURIComponent(seg)))
    .join("/");
}

function authHeader(cfg: NasConfig): string {
  return "Basic " + Buffer.from(cfg.username + ":" + cfg.password, "utf8").toString("base64");
}

function baseUrl(cfg: NasConfig): URL {
  return new URL(cfg.url);
}

function requestOptions(cfg: NasConfig, remotePath: string, method: string, extra: Record<string, string> = {}) {
  const u = baseUrl(cfg);
  const encoded = encodePath(remotePath);
  const isHttps = u.protocol === "https:";
  return {
    isHttps,
    options: {
      protocol: u.protocol,
      hostname: u.hostname,
      port: u.port || (isHttps ? 443 : 80),
      path: (u.pathname.replace(/\/+$/, "") || "") + encoded,
      method,
      headers: {
        Authorization: authHeader(cfg),
        "User-Agent": "english-hub-v2",
        ...extra,
      },
      timeout: 20000,
    } as http.RequestOptions,
  };
}

/**
 * 从 WebDAV 的 207 XML 里解析条目（命名空间无关）。
 *
 * 返回的 path 一律是**服务器上的绝对路径**，这样 walk 递归时可以直接用。
 * requestPath 用于识别并剔除「当前目录自身」那一条。
 */
export function parseMultiStatus(
  xml: string,
  requestPath: string,
  opts: { includeSelf?: boolean; urlPrefix?: string } = {}
): DavEntry[] {
  const out: DavEntry[] = [];
  const blocks = xml.match(/<[^>]*response[\s>][\s\S]*?<\/[^>]*response>/gi) ?? [];

  const self = normalizePath(requestPath);
  const prefix = (opts.urlPrefix ?? "").replace(/\/+$/, "");

  for (const block of blocks) {
    const hrefRaw = /<[^>]*href[^>]*>([\s\S]*?)<\/[^>]*href>/i.exec(block)?.[1] ?? "";
    if (!hrefRaw) continue;

    // WebDAV 返回的是 XML，href 里的 & < > " 都被实体转义过（例如文件名含 & 会变成 &amp;）。
    // 而且不同服务器处理顺序不同：有的先百分号编码再 XML 转义，有的反过来。
    // 所以「反转义 → 解码 → 再反转义」兜住两种，否则路径对不上会 404。
    const unescaped = unescapeXml(hrefRaw.trim());

    let p: string;
    try {
      p = unescapeXml(decodeURIComponent(unescaped));
    } catch {
      p = unescaped;
    }

    if (p.startsWith("http://") || p.startsWith("https://")) {
      try {
        p = new URL(p).pathname;
      } catch {
        /* 保留原样 */
      }
    }

    // 服务器地址若带路径前缀（如 http://nas/dav），要剥掉
    if (prefix && p.startsWith(prefix)) p = p.slice(prefix.length);

    p = normalizePath(p);
    if (p === "/") continue; // 根自身

    const name = p.split("/").pop() ?? "";
    if (!name) continue;
    if (!opts.includeSelf && p === self) continue; // 目录自身

    const isDir = /<[^>]*resourcetype[^>]*>[\s\S]*?collection/i.test(block);
    const size = Number(/<[^>]*getcontentlength[^>]*>(\d+)</i.exec(block)?.[1] ?? 0);
    const mtimeStr = /<[^>]*getlastmodified[^>]*>([\s\S]*?)</i.exec(block)?.[1] ?? "";
    const mtime = mtimeStr ? Date.parse(mtimeStr) || null : null;

    out.push({ name, path: p, isDir, size, mtime });
  }

  return out;
}

/** XML 实体反转义（WebDAV 的 href 是 XML 文本） */
export function unescapeXml(s: string): string {
  return s
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#x27;/g, "'")
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, "&"); // &amp; 必须最后处理，否则会把 &amp;lt; 错解成 <
}

/** 统一成「以 / 开头、无末尾斜杠」的形式；根保持 "/" */
function normalizePath(p: string): string {
  let s = String(p || "/").trim();
  if (!s.startsWith("/")) s = "/" + s;
  s = s.replace(/\/{2,}/g, "/");
  s = s.replace(/\/+$/, "");
  return s || "/";
}

export class WebDavClient {
  // 注意：Node 的类型擦除不支持「构造函数参数属性」，所以写成普通字段
  private cfg: NasConfig;

  constructor(cfg: NasConfig) {
    this.cfg = cfg;
  }

  /** 列出一个目录下的条目（不含自己） */
  async propfind(remotePath: string, depth: 1 | 0 = 1): Promise<DavEntry[]> {
    const { isHttps, options } = requestOptions(this.cfg, remotePath, "PROPFIND", {
      Depth: String(depth),
      "Content-Type": "application/xml; charset=utf-8",
      "Content-Length": String(Buffer.byteLength(PROPFIND_BODY)),
    });

    const xml = await new Promise<string>((resolve, reject) => {
      const lib = isHttps ? https : http;
      const req = lib.request(options, (res) => {
        if (res.statusCode === 401) {
          reject(new Error("AUTH_FAILED：账号或密码不对"));
          res.resume();
          return;
        }
        if (res.statusCode !== 207 && res.statusCode !== 200) {
          reject(new Error("HTTP " + res.statusCode));
          res.resume();
          return;
        }
        const chunks: Buffer[] = [];
        res.on("data", (c: Buffer) => chunks.push(c));
        res.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
      });
      req.on("timeout", () => {
        req.destroy(new Error("TIMEOUT"));
      });
      req.on("error", reject);
      req.write(PROPFIND_BODY);
      req.end();
    });

    const entries = parseMultiStatus(xml, remotePath, { urlPrefix: baseUrl(this.cfg).pathname });
    return entries;
  }

  /** 取单个路径信息 */
  async stat(remotePath: string): Promise<DavEntry | null> {
    const { isHttps, options } = requestOptions(this.cfg, remotePath, "PROPFIND", {
      Depth: "0",
      "Content-Type": "application/xml; charset=utf-8",
      "Content-Length": String(Buffer.byteLength(PROPFIND_BODY)),
    });

    const xml = await new Promise<string>((resolve, reject) => {
      const lib = isHttps ? https : http;
      const req = lib.request(options, (res) => {
        if (res.statusCode === 401) {
          reject(new Error("AUTH_FAILED：账号或密码不对"));
          res.resume();
          return;
        }
        if (res.statusCode === 404) {
          res.resume();
          resolve("");
          return;
        }
        const chunks: Buffer[] = [];
        res.on("data", (c: Buffer) => chunks.push(c));
        res.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
      });
      req.on("timeout", () => req.destroy(new Error("TIMEOUT")));
      req.on("error", reject);
      req.write(PROPFIND_BODY);
      req.end();
    });

    if (!xml) return null;
    const entries = parseMultiStatus(xml, remotePath, { includeSelf: true, urlPrefix: baseUrl(this.cfg).pathname });
    return entries[0] ?? null;
  }

  /** 发起 GET（可带 Range），返回原始响应供上层转发 */
  get(remotePath: string, range?: string): Promise<http.IncomingMessage> {
    const { isHttps, options } = requestOptions(this.cfg, remotePath, "GET", range ? { Range: range } : {});
    return new Promise((resolve, reject) => {
      const lib = isHttps ? https : http;
      const req = lib.request(options, (res) => {
        if (res.statusCode === 401) {
          res.resume();
          reject(new Error("AUTH_FAILED"));
          return;
        }
        if (res.statusCode !== 200 && res.statusCode !== 206) {
          res.resume();
          reject(new Error("HTTP " + res.statusCode));
          return;
        }
        resolve(res);
      });
      req.on("timeout", () => req.destroy(new Error("TIMEOUT")));
      req.on("error", reject);
      req.end();
    });
  }

  /**
   * 递归遍历整棵树（带数量上限，防止意外扫爆）。
   *
   * WebDAV 每列一个目录都是一次网络往返，串行扫几千个目录会很慢，
   * 所以按批并发（默认 8 路）。并发太高会把 NAS 打满，反而更慢。
   */
  async walk(
    rootPath: string,
    maxFiles = 50000,
    maxDepth = 12,
    concurrency = 8,
    onProgress?: (found: number, dirsDone: number) => void
  ): Promise<Array<{ path: string; isDir: boolean; size: number; mtime: number | null }>> {
    const out: Array<{ path: string; isDir: boolean; size: number; mtime: number | null }> = [];
    const queue: Array<{ p: string; depth: number }> = [{ p: rootPath, depth: 0 }];
    let dirsDone = 0;
    let firstError: unknown = null;

    while (queue.length && out.length < maxFiles) {
      const batch = queue.splice(0, concurrency);

      const results = await Promise.all(
        batch.map(async (item) => {
          try {
            const entries = await this.propfind(item.p, 1);
            return { depth: item.depth, entries };
          } catch (e) {
            return { depth: item.depth, entries: [] as DavEntry[], error: e };
          }
        })
      );

      for (const r of results) {
        dirsDone++;
        if (r.error && !firstError) firstError = r.error;
        for (const e of r.entries) {
          if (out.length >= maxFiles) break;
          out.push({ path: e.path, isDir: e.isDir, size: e.size, mtime: e.mtime });
          if (e.isDir && r.depth < maxDepth) queue.push({ p: e.path, depth: r.depth + 1 });
        }
      }

      onProgress?.(out.length, dirsDone);

      // 根目录就失败（一个条目都没拿到）说明认证或路径有问题，直接报错
      if (firstError && dirsDone <= concurrency && out.length === 0) throw firstError;
    }

    return out;
  }
}
