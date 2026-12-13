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
    return { config: { url: raw.url.replace(/\/+$/, ""), username: raw.username, password: raw.password } };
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

/** 从 WebDAV 的 207 XML 里解析条目（命名空间无关） */
export function parseMultiStatus(xml: string, basePath: string): DavEntry[] {
  const out: DavEntry[] = [];
  const blocks = xml.match(/<[^>]*response[\s>][\s\S]*?<\/[^>]*response>/gi) ?? [];

  for (const block of blocks) {
    const hrefRaw = /<[^>]*href[^>]*>([\s\S]*?)<\/[^>]*href>/i.exec(block)?.[1] ?? "";
    if (!hrefRaw) continue;
    const href = decodeURIComponent(hrefRaw.trim());
    const isDir = /<[^>]*resourcetype[^>]*>[\s\S]*?collection/i.test(block);
    const size = Number(/<[^>]*getcontentlength[^>]*>(\d+)</i.exec(block)?.[1] ?? 0);
    const mtimeStr = /<[^>]*getlastmodified[^>]*>([\s\S]*?)</i.exec(block)?.[1] ?? "";
    const mtime = mtimeStr ? Date.parse(mtimeStr) || null : null;

    // 去掉 base 前缀，得到相对 basePath 的路径
    let p = href;
    if (p.startsWith("http://") || p.startsWith("https://")) {
      try {
        p = new URL(p).pathname;
      } catch {
        /* 保留原样 */
      }
    }
    const normalizedBase = basePath.replace(/\/+$/, "");
    if (normalizedBase && p.startsWith(normalizedBase)) p = p.slice(normalizedBase.length);
    if (!p.startsWith("/")) p = "/" + p;

    const name = p.replace(/\/+$/, "").split("/").pop() ?? "";
    out.push({ name, path: p, isDir, size, mtime });
  }

  return out;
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

    const entries = parseMultiStatus(xml, remotePath);
    // 去掉「目录自己」那一条
    const self = remotePath.replace(/\/+$/, "") || "/";
    return entries.filter((e) => {
      const p = e.path.replace(/\/+$/, "") || "/";
      return p !== self;
    });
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
    const entries = parseMultiStatus(xml, "/");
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

  /** 递归遍历整棵树（带数量上限，防止意外扫爆） */
  async walk(rootPath: string, maxFiles = 50000, maxDepth = 12): Promise<Array<{ path: string; isDir: boolean; size: number; mtime: number | null }>> {
    const out: Array<{ path: string; isDir: boolean; size: number; mtime: number | null }> = [];
    const queue: Array<{ p: string; depth: number }> = [{ p: rootPath, depth: 0 }];

    while (queue.length && out.length < maxFiles) {
      const { p, depth } = queue.shift()!;
      let entries: DavEntry[];
      try {
        entries = await this.propfind(p, 1);
      } catch (e) {
        if (out.length === 0) throw e; // 根目录出错要报
        continue;
      }
      for (const e of entries) {
        if (out.length >= maxFiles) break;
        out.push({ path: e.path, isDir: e.isDir, size: e.size, mtime: e.mtime });
        if (e.isDir && depth < maxDepth) queue.push({ p: e.path, depth: depth + 1 });
      }
    }

    return out;
  }
}
