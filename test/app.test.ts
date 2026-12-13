import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import type { DatabaseSync } from "node:sqlite";
import { openDb } from "../src/server/db.ts";
import { createApp, type AppOptions } from "../src/server/app.ts";

interface Env {
  root: string;
  dataDir: string;
  mediaRoot: string;
  db: DatabaseSync;
}

/** 造临时环境：data 目录 + media 目录 + 一个内容可预测的 1000 字节文件 */
function setup(): Env {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "els-app-"));
  const dataDir = path.join(root, "data");
  const mediaRoot = path.join(root, "media");
  fs.mkdirSync(path.join(mediaRoot, "raz", "B"), { recursive: true });

  const buf = Buffer.alloc(1000);
  for (let i = 0; i < 1000; i++) buf[i] = i % 256;
  fs.writeFileSync(path.join(mediaRoot, "raz", "B", "sample.mp3"), buf);

  const db = openDb(dataDir);
  db.prepare("INSERT INTO series (id, name, kind) VALUES (?,?,?)").run("raz", "RAZ", "分级读物");
  db.prepare("INSERT INTO items (id, series_id, title, seq, kind, level) VALUES (?,?,?,?,?,?)")
    .run("it1", "raz", "The Big Cat", 12, "book", "RAZ B");
  db.prepare("INSERT INTO assets (id, item_id, rel_path, mime, size_bytes, role) VALUES (?,?,?,?,?,?)")
    .run("as1", "it1", "raz/B/sample.mp3", "audio/mpeg", 1000, "audio");
  db.prepare("INSERT INTO assets (id, item_id, rel_path, mime, size_bytes, role) VALUES (?,?,?,?,?,?)")
    .run("evil", "it1", "../../etc/passwd", "text/plain", 10, "pdf");

  return { root, dataDir, mediaRoot, db };
}

async function listen(server: Server): Promise<string> {
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  return "http://127.0.0.1:" + (server.address() as AddressInfo).port;
}

async function dispose(env: Env, server?: Server): Promise<void> {
  if (server) await new Promise<void>((r) => server.close(() => r()));
  try { env.db.close(); } catch { /* 已关闭 */ }
  // Windows 上 WAL 需要一点时间释放句柄
  for (let i = 0; i < 5; i++) {
    try {
      fs.rmSync(env.root, { recursive: true, force: true });
      return;
    } catch {
      await new Promise((r) => setTimeout(r, 30));
    }
  }
}

/** 起应用 → 跑断言 → 清理 */
async function withApp(
  fn: (ctx: { base: string; env: Env }) => Promise<void>,
  extra?: Partial<AppOptions>
): Promise<void> {
  const env = setup();
  const server = createApp({ db: env.db, mediaRoot: env.mediaRoot, webDist: null, ...extra });
  const base = await listen(server);
  try {
    await fn({ base, env });
  } finally {
    await dispose(env, server);
  }
}

/* ---------------- 数据库 ---------------- */

test("迁移建表齐全", () => {
  const env = setup();
  try {
    const tables = env.db
      .prepare("SELECT name FROM sqlite_master WHERE type='table' ORDER BY name")
      .all()
      .map((r) => String((r as { name: unknown }).name));
    for (const t of ["assets", "book_reads", "books", "children", "day_tasks", "items", "progress", "recordings", "sessions", "series"]) {
      assert.ok(tables.includes(t), "缺少表 " + t);
    }
  } finally {
    void dispose(env);
  }
});

test("迁移幂等：重复打开不会重复执行", () => {
  const env = setup();
  const { dataDir } = env;
  try {
    env.db.close();
    const again = openDb(dataDir);
    const row = again.prepare("SELECT COUNT(*) AS n FROM schema_migrations").get() as { n: number };
    assert.equal(Number(row.n), 1);
    again.close();
  } finally {
    void dispose(env);
  }
});

test("删除 series 时 items 置空而不是被删", () => {
  const env = setup();
  try {
    env.db.prepare("DELETE FROM series WHERE id = ?").run("raz");
    const item = env.db.prepare("SELECT series_id FROM items WHERE id = ?").get("it1") as { series_id: string | null };
    assert.equal(item.series_id, null);
  } finally {
    void dispose(env);
  }
});

/* ---------------- API ---------------- */

test("API：health / series / items / 详情 / 404", async () => {
  await withApp(async ({ base }) => {
    const h = await fetch(base + "/api/health");
    assert.equal(h.status, 200);
    assert.equal(((await h.json()) as { ok: boolean }).ok, true);

    const series = (await (await fetch(base + "/api/series")).json()) as unknown[];
    assert.equal(series.length, 1);

    const items = (await (await fetch(base + "/api/items?series=raz")).json()) as Array<{ id: string; asset_count: number }>;
    assert.equal(items.length, 1);
    assert.equal(items[0].id, "it1");
    assert.equal(Number(items[0].asset_count), 2);

    const detail = (await (await fetch(base + "/api/items/it1")).json()) as {
      item: { title: string };
      assets: unknown[];
    };
    assert.equal(detail.item.title, "The Big Cat");
    assert.equal(detail.assets.length, 2);

    assert.equal((await fetch(base + "/api/items/nope")).status, 404);
  });
});

test("API：按级别与关键词过滤", async () => {
  await withApp(async ({ base, env }) => {
    env.db.prepare("INSERT INTO items (id, title, kind, level) VALUES (?,?,?,?)").run("it2", "Other Book", "audio", "RAZ C");

    const byLevel = (await (await fetch(base + "/api/items?level=RAZ%20B")).json()) as Array<{ id: string }>;
    assert.deepEqual(byLevel.map((x) => x.id), ["it1"]);

    const byQuery = (await (await fetch(base + "/api/items?q=Other")).json()) as Array<{ id: string }>;
    assert.deepEqual(byQuery.map((x) => x.id), ["it2"]);
  });
});

/* ---------------- 媒体流式 ---------------- */

test("媒体：无 Range → 200 全量", async () => {
  await withApp(async ({ base }) => {
    const r = await fetch(base + "/media/as1");
    assert.equal(r.status, 200);
    assert.equal(r.headers.get("accept-ranges"), "bytes");
    assert.equal(r.headers.get("content-type"), "audio/mpeg");
    const body = Buffer.from(await r.arrayBuffer());
    assert.equal(body.length, 1000);
    assert.equal(body[0], 0);
    assert.equal(body[999], 999 % 256);
  });
});

test("媒体：bytes=0-99 → 206 前 100 字节", async () => {
  await withApp(async ({ base }) => {
    const r = await fetch(base + "/media/as1", { headers: { Range: "bytes=0-99" } });
    assert.equal(r.status, 206);
    assert.equal(r.headers.get("content-range"), "bytes 0-99/1000");
    assert.equal(r.headers.get("content-length"), "100");
    const body = Buffer.from(await r.arrayBuffer());
    assert.equal(body.length, 100);
    assert.equal(body[50], 50);
  });
});

test("媒体：bytes=900- → 206 尾部（续播场景）", async () => {
  await withApp(async ({ base }) => {
    const r = await fetch(base + "/media/as1", { headers: { Range: "bytes=900-" } });
    assert.equal(r.status, 206);
    assert.equal(r.headers.get("content-range"), "bytes 900-999/1000");
    const body = Buffer.from(await r.arrayBuffer());
    assert.equal(body.length, 100);
    assert.equal(body[0], 900 % 256);
  });
});

test("媒体：往返拼接能还原原文件（模拟播放器拖动）", async () => {
  await withApp(async ({ base }) => {
    const a = Buffer.from(await (await fetch(base + "/media/as1", { headers: { Range: "bytes=0-499" } })).arrayBuffer());
    const b = Buffer.from(await (await fetch(base + "/media/as1", { headers: { Range: "bytes=500-999" } })).arrayBuffer());
    const joined = Buffer.concat([a, b]);
    assert.equal(joined.length, 1000);
    for (let i = 0; i < 1000; i++) assert.equal(joined[i], i % 256);
  });
});

test("媒体：越界 Range → 416", async () => {
  await withApp(async ({ base }) => {
    const r = await fetch(base + "/media/as1", { headers: { Range: "bytes=5000-" } });
    assert.equal(r.status, 416);
    assert.equal(r.headers.get("content-range"), "bytes */1000");
  });
});

test("媒体：HEAD 只回头不回体", async () => {
  await withApp(async ({ base }) => {
    const r = await fetch(base + "/media/as1", { method: "HEAD" });
    assert.equal(r.status, 200);
    assert.equal(r.headers.get("content-length"), "1000");
    assert.equal((await r.arrayBuffer()).byteLength, 0);
  });
});

test("媒体：路径穿越的脏数据被拒（不泄露系统文件）", async () => {
  await withApp(async ({ base }) => {
    const r = await fetch(base + "/media/evil");
    assert.equal(r.status, 404);
    assert.ok(!(await r.text()).includes("root:"), "绝不能返回系统文件内容");
  });
});

test("媒体：不存在的 asset → 404", async () => {
  await withApp(async ({ base }) => {
    assert.equal((await fetch(base + "/media/not-exist")).status, 404);
  });
});

/* ---------------- 鉴权 ---------------- */

test("密码保护：无口令 401、错口令 401、对口令 200", async () => {
  await withApp(
    async ({ base }) => {
      assert.equal((await fetch(base + "/api/health")).status, 401);
      assert.equal((await fetch(base + "/api/health", { headers: { "x-app-password": "nope" } })).status, 401);
      assert.equal((await fetch(base + "/api/health", { headers: { "x-app-password": "s3cret" } })).status, 200);
      // 媒体同样受保护
      assert.equal((await fetch(base + "/media/as1")).status, 401);
    },
    { password: "s3cret" }
  );
});
