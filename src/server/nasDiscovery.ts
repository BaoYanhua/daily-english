/**
 * NAS 自动找回。
 *
 * 极空间在路由器上走 DHCP —— 每次重启/租约到期都可能换 IP。
 * 2026-12-18 一天里就变了 4 次（.209 → .216 → .239 → .246），
 * 一变：所有 /media/... 与 /resources/.../file 都 TIMEOUT → 书页「没有渲染出书页」。
 *
 * 做法：
 *   1) 按本机 IPv4 的 /24 网段逐个 TCP 探测 NAS 端口（默认 5005）
 *   2) 对能连上的主机，用 data/nas.json 的账号密码试一次 WebDAV PROPFIND
 *      → 207/200 的才是我们的 NAS（401 是别的设备）
 *   3) 找到后把新 url 写回 data/nas.json，并就地更新 cfg.url
 */
import net from "node:net";
import http from "node:http";
import https from "node:https";
import os from "node:os";
import fs from "node:fs";
import path from "node:path";
import type { NasConfig } from "./webdav.ts";

/**
 * Linux 的默认网关（/proc/net/route）——Docker bridge 网络里它就是宿主机（NAS 自己）。
 * Windows / 拿不到时返回空数组。
 */
function defaultGateways(): string[] {
  try {
    const lines = fs.readFileSync("/proc/net/route", "utf8").split("\n").slice(1);
    for (const l of lines) {
      const p = l.trim().split(/\s+/);
      if (p[1] !== "00000000") continue; // default route 的 Destination 是 0.0.0.0
      const hex = p[2];
      if (!hex || hex.length !== 8) continue;
      // 小端序：每 2 位十六进制是一段，要从高位往低位读
      const b: number[] = [];
      for (let i = 6; i >= 0; i -= 2) b.push(parseInt(hex.slice(i, i + 2), 16));
      return [b.join(".")];
    }
  } catch {
    /* 非 Linux 或读不到 → 忽略 */
  }
  return [];
}

/**
 * 本机所有 IPv4 所在 /24 网段的候选地址（不含本机自己的地址）
 * + 容器里的额外候选：NAS_HOSTS 环境变量 / host.docker.internal / 默认网关。
 *
 * 为什么：Docker（bridge 网络）里 os.networkInterfaces() 只有 172.x 容器网段，
 * 扫不到 NAS 的局域网网段；极端情况（NAS 的 WebDAV 只绑了 LAN IP）连网关也不通 →
 * 可以用 NAS_HOSTS=<NAS 的局域网 IP> 显式告诉它。
 */
export function candidateHosts(): string[] {
  const out = new Set<string>();
  for (const list of Object.values(os.networkInterfaces())) {
    for (const ni of list ?? []) {
      if (ni.family !== "IPv4" || ni.internal) continue;
      if (ni.address.startsWith("169.254.")) continue;
      const p = ni.address.split(".");
      if (p.length !== 4) continue;
      const prefix = p.slice(0, 3).join(".");
      for (let i = 1; i <= 254; i++) {
        const h = prefix + "." + i;
        if (h !== ni.address) out.add(h);
      }
    }
  }
  // 局域网候选在前；容器里的额外候选放后面（可能是主机名，不一定是 IPv4）
  for (const h of (process.env.NAS_HOSTS ?? "").split(",").map((s) => s.trim()).filter(Boolean)) out.add(h);
  out.add("host.docker.internal");
  for (const g of defaultGateways()) out.add(g);
  return [...out];
}

/** TCP 端口能不能连上（默认 800ms 超时） */
export function probeTcp(host: string, port: number, timeoutMs = 800): Promise<boolean> {
  return new Promise((resolve) => {
    const s = net.connect({ host, port, timeout: timeoutMs });
    let settled = false;
    const done = (ok: boolean) => {
      if (settled) return;
      settled = true;
      s.destroy();
      resolve(ok);
    };
    s.once("connect", () => done(true));
    s.once("timeout", () => done(false));
    s.once("error", () => done(false));
  });
}

function encodePath(p: string): string {
  return ("/" + String(p || "/").replace(/^\/+/, ""))
    .split("/")
    .map((seg) => (seg === "" ? "" : encodeURIComponent(seg)))
    .join("/");
}

/** 用 nas.json 的账号对这个地址试一次 WebDAV PROPFIND：207/200 才算「是我们的 NAS」 */
function davProbe(url: string, cfg: NasConfig, timeoutMs = 2500): Promise<boolean> {
  return new Promise((resolve) => {
    let u: URL;
    try {
      u = new URL(url);
    } catch {
      resolve(false);
      return;
    }
    const isHttps = u.protocol === "https:";
    const lib = isHttps ? https : http;
    const auth = "Basic " + Buffer.from(cfg.username + ":" + cfg.password).toString("base64");
    const req = lib.request(
      {
        hostname: u.hostname,
        port: u.port || (isHttps ? 443 : 80),
        path: encodePath(cfg.root ?? "/"),
        method: "PROPFIND",
        headers: { Authorization: auth, Depth: "0", "Content-Length": "0" },
        timeout: timeoutMs,
      },
      (res) => {
        res.resume();
        resolve(res.statusCode === 207 || res.statusCode === 200);
      }
    );
    req.on("timeout", () => {
      req.destroy();
      resolve(false);
    });
    req.on("error", () => resolve(false));
    req.end();
  });
}

/** 扫局域网找 NAS：返回新的 url（如 http://<局域网IP>:5005），找不到返回 null */
export async function discoverNas(
  cfg: NasConfig,
  opts: { concurrency?: number; timeoutMs?: number; hosts?: string[] } = {}
): Promise<string | null> {
  const u = new URL(cfg.url);
  const port = Number(u.port || (u.protocol === "https:" ? 443 : 80));
  const hosts = opts.hosts ?? candidateHosts();
  const concurrency = opts.concurrency ?? 64;
  const timeout = opts.timeoutMs ?? 700;

  // 1) 先找端口开的
  const open: string[] = [];
  let idx = 0;
  await Promise.all(
    Array.from({ length: concurrency }, async () => {
      for (;;) {
        const i = idx++;
        if (i >= hosts.length) return;
        if (await probeTcp(hosts[i], port, timeout)) open.push(hosts[i]);
      }
    })
  );

  // 2) 端口开的里面，认证一下确认是我们的 NAS
  for (const h of open) {
    const url = u.protocol + "//" + h + ":" + port;
    if (await davProbe(url, cfg)) return url;
  }
  return null;
}

/** 把新 url 写回 data/nas.json（保留其它字段与中文） */
export function updateNasUrl(dataDir: string, url: string): void {
  try {
    const file = path.join(dataDir, "nas.json");
    const j = JSON.parse(fs.readFileSync(file, "utf8")) as Record<string, unknown>;
    j.url = url;
    fs.writeFileSync(file, JSON.stringify(j, null, 2), "utf8");
  } catch {
    /* 写不进去不影响这次使用 */
  }
}

/** 正在找的 Promise —— 多路并发失败时只扫一次 */
let inflight: Promise<string | null> | null = null;

/**
 * 找 NAS + 更新配置（单飞）。
 * 找到就改 cfg.url（同一个对象，调用方的 nas 立刻生效）并写回 nas.json。
 */
export function rediscoverNas(cfg: NasConfig, dataDir: string): Promise<string | null> {
  if (!inflight) {
    inflight = discoverNas(cfg)
      .then((found) => {
        if (found) {
          cfg.url = found;
          updateNasUrl(dataDir, found);
        }
        return found;
      })
      .finally(() => {
        inflight = null;
      });
  }
  return inflight;
}
