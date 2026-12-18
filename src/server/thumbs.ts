/**
 * 视频缩略图：用 ffmpeg 从视频里抽一帧（存 data/thumbs/<id>.jpg）。
 *
 * 用在两处：
 *   1) 动画的「集」列表 / 系列的封面 —— /api/thumb/<resourceId>
 *   2) 牛津树书的封面 —— 另由 scripts/make-covers.ts 抽到 data/covers/<itemId>.jpg
 *      （/covers/<itemId> 的既有逻辑先读磁盘缓存，文件在了就直接用）
 *
 * ffmpeg 二进制来自 npm 包 @ffmpeg-installer/win32-x64（npm 上直接带 exe，不用 GitHub 下载）。
 * 没装 ffmpeg 也不报错 —— 只是缩略图 404，前端回退到文字。
 */

import fs from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);

let cachedBin: string | null | undefined;

export function ffmpegPath(): string | null {
  if (cachedBin !== undefined) return cachedBin;
  const env = process.env.FFMPEG_PATH;
  if (env && fs.existsSync(env)) return (cachedBin = env);
  try {
    const pkg = require.resolve("@ffmpeg-installer/win32-x64/package.json");
    const exe = path.join(path.dirname(pkg), "ffmpeg.exe");
    if (fs.existsSync(exe)) return (cachedBin = exe);
  } catch {
    /* 没装这个包 */
  }
  cachedBin = null;
  return null;
}

export function thumbPath(dataDir: string, id: string): string {
  const safe = id.replace(/[^a-zA-Z0-9_-]/g, "_");
  return path.join(dataDir, "thumbs", safe + ".jpg");
}

export function readThumb(dataDir: string, id: string): Buffer | null {
  try {
    return fs.readFileSync(thumbPath(dataDir, id));
  } catch {
    return null;
  }
}

/** 每个系列从第几秒抽一帧当缩略图（避开片头） */
const THUMB_AT: Record<string, number> = {
  peppa: 8,
  penelope: 5,
  littlefox: 2,
  cocomelon: 2,
  "magic-school-bus": 5,
  bluey: 4,
  caillou: 5,
  maisy: 3,
  dora: 5,
  mickey: 5,
  "hey-duggee": 4,
  fixies: 5,
  "journey-west": 4,
  "animal-kingdom": 2,
  "big-muzzy": 3,
  "wow-english": 3,
  "yakka-dee": 2,
  "pip-posy": 4,
  "didi-day": 1,
};

export function thumbAtSec(series: string | null | undefined): number {
  if (!series) return 3;
  return THUMB_AT[series] ?? 3;
}

/* ---------------- 并发控制：最多同时跑 3 个 ffmpeg ---------------- */

const MAX_CONCURRENT = 3;
let running = 0;
const waiters: Array<() => void> = [];

function acquire(): Promise<void> {
  if (running < MAX_CONCURRENT) {
    running++;
    return Promise.resolve();
  }
  return new Promise<void>((resolve) => {
    waiters.push(() => {
      running++;
      resolve();
    });
  });
}

function release(): void {
  running--;
  const next = waiters.shift();
  if (next) next();
}

function runFfmpeg(bin: string, url: string, out: string, atSec: number, width: number): Promise<boolean> {
  return new Promise((resolve) => {
    try {
      fs.mkdirSync(path.dirname(out), { recursive: true });
    } catch {
      /* ignore */
    }
    const args = [
      "-y",
      "-loglevel",
      "error",
      "-ss",
      String(atSec),
      "-i",
      url,
      "-frames:v",
      "1",
      "-vf",
      "scale=" + width + ":-2",
      "-q:v",
      "5",
      out,
    ];
    let done = false;
    let timer: NodeJS.Timeout | null = null;
    const finish = (ok: boolean) => {
      if (done) return;
      done = true;
      if (timer) clearTimeout(timer);
      resolve(ok && fs.existsSync(out));
    };
    let p: ReturnType<typeof spawn>;
    try {
      p = spawn(bin, args, { stdio: "ignore", windowsHide: true });
    } catch {
      return resolve(false);
    }
    timer = setTimeout(() => {
      try {
        p.kill();
      } catch {
        /* ignore */
      }
      finish(false);
    }, 25000);
    p.on("close", (code) => finish(code === 0));
    p.on("error", () => finish(false));
  });
}

const inflight = new Map<string, Promise<boolean>>();

/**
 * 确保缩略图存在：有缓存直接 true；否则抽一帧（同一张只会有一个 ffmpeg 在跑）。
 */
export function ensureThumb(
  dataDir: string,
  id: string,
  url: string,
  atSec = 3,
  width = 320
): Promise<boolean> {
  if (readThumb(dataDir, id)) return Promise.resolve(true);
  const existing = inflight.get(id);
  if (existing) return existing;
  const p = (async () => {
    const bin = ffmpegPath();
    if (!bin) return false;
    await acquire();
    try {
      const ok = await runFfmpeg(bin, url, thumbPath(dataDir, id), atSec, width);
      return ok;
    } finally {
      release();
      inflight.delete(id);
    }
  })();
  inflight.set(id, p);
  return p;
}

export interface BatchProgress {
  done: number;
  total: number;
  ok: number;
}

/** 批量抽（脚本用）：限并发、返回成功数 */
export async function buildThumbs(
  jobs: Array<{ id: string; out: string; url: string; atSec: number }>,
  onProgress?: (p: BatchProgress) => void,
  concurrency = 4
): Promise<{ ok: number; fail: number }> {
  const bin = ffmpegPath();
  if (!bin) throw new Error("没找到 ffmpeg（npm i -D @ffmpeg-installer/win32-x64）");
  const ff: string = bin;
  let idx = 0;
  let done = 0;
  let ok = 0;
  let fail = 0;
  async function worker() {
    while (idx < jobs.length) {
      const job = jobs[idx++];
      let good = false;
      if (!fs.existsSync(job.out)) {
        await acquire();
        try {
          good = await runFfmpeg(ff, job.url, job.out, job.atSec, 320);
        } finally {
          release();
        }
      } else {
        good = true;
      }
      if (good) ok++;
      else fail++;
      done++;
      onProgress?.({ done, total: jobs.length, ok });
    }
  }
  await Promise.all(Array.from({ length: concurrency }, () => worker()));
  return { ok, fail };
}
