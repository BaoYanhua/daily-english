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
import { candidateHosts, probeTcp } from "../src/server/nasDiscovery.ts";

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
  const server = createApp({ db: env.db, mediaRoot: env.mediaRoot, dataDir: env.dataDir, webDist: null, ...extra });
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
    const countOf = (db: { prepare: (s: string) => { get: () => unknown } }): number =>
      Number((db.prepare("SELECT COUNT(*) AS n FROM schema_migrations").get() as { n: number }).n);

    const before = countOf(env.db);
    assert.ok(before >= 1, "首次打开应至少执行一个迁移");

    env.db.close();
    const again = openDb(dataDir);
    assert.equal(countOf(again), before, "第二次打开不应再执行任何迁移");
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

/* ---------------- 学习进度 ---------------- */

const postJson = (url: string, body: unknown) =>
  fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });

test("bootstrap：自动建孩子并返回计数", async () => {
  await withApp(async ({ base }) => {
    const b = (await (await fetch(base + "/api/bootstrap")).json()) as {
      child: { id: string; name: string };
      children: unknown[];
      counts: { items: number; assets: number };
    };
    assert.ok(b.child.id, "应自动创建一个孩子");
    assert.equal(b.children.length, 1);
    assert.equal(Number(b.counts.items), 1);
    assert.equal(Number(b.counts.assets), 2);
  });
});

test("进度：上报后可读回，重复上报只更新不新增", async () => {
  await withApp(async ({ base }) => {
    const r1 = await postJson(base + "/api/progress", { itemId: "it1", position: 42, countPlay: true });
    assert.equal(r1.status, 200);
    const p1 = (await r1.json()) as { position: number; play_count: number };
    assert.equal(p1.position, 42);
    assert.equal(p1.play_count, 1);

    const r2 = await postJson(base + "/api/progress", { itemId: "it1", position: 90 });
    const p2 = (await r2.json()) as { position: number; play_count: number };
    assert.equal(p2.position, 90);
    assert.equal(p2.play_count, 1, "不带 countPlay 不应增加播放次数");

    const detail = (await (await fetch(base + "/api/items/it1")).json()) as {
      progress: { position: number } | null;
    };
    assert.equal(detail.progress?.position, 90);
  });
});

test("进度：finished 一旦置位不会被覆盖回 0", async () => {
  await withApp(async ({ base }) => {
    await postJson(base + "/api/progress", { itemId: "it1", position: 100, finished: true });
    const back = await postJson(base + "/api/progress", { itemId: "it1", position: 10, finished: false });
    const row = (await back.json()) as { finished: number };
    assert.equal(row.finished, 1, "已读完的书不应被重新标记为未读完");
  });
});

test("进度：不同孩子互相隔离", async () => {
  await withApp(async ({ base, env }) => {
    // 先让孩子 A 产生进度
    await postJson(base + "/api/progress", { itemId: "it1", position: 30 });

    // 再插入孩子 B，用 B 上报
    env.db.prepare("INSERT INTO children (id, name) VALUES (?, ?)").run("c2", "二宝");
    await postJson(base + "/api/progress", { itemId: "it1", position: 77, childId: "c2" });

    const rows = env.db
      .prepare("SELECT child_id, position FROM progress ORDER BY child_id")
      .all() as Array<{ child_id: string; position: number }>;

    assert.equal(rows.length, 2, "两个孩子各有一条进度");
    const byChild = Object.fromEntries(rows.map((r) => [r.child_id, r.position]));
    assert.equal(Object.values(byChild).sort().join(","), "30,77");
  });
});

test("进度：不存在的条目返回 404", async () => {
  await withApp(async ({ base }) => {
    const r = await postJson(base + "/api/progress", { itemId: "nope", position: 1 });
    assert.equal(r.status, 404);
  });
});

test("学习流水：写入 sessions", async () => {
  await withApp(async ({ base, env }) => {
    const r = await postJson(base + "/api/sessions", { itemId: "it1", kind: "watch", minutes: 12 });
    assert.equal(r.status, 201);
    const row = env.db.prepare("SELECT kind, minutes FROM sessions WHERE item_id = ?").get("it1") as {
      kind: string;
      minutes: number;
    };
    assert.equal(row.kind, "watch");
    assert.equal(Number(row.minutes), 12);
  });
});

test("学习流水：非法 kind 回退为 watch，minutes 被夹紧", async () => {
  await withApp(async ({ base, env }) => {
    await postJson(base + "/api/sessions", { itemId: "it1", kind: "hack", minutes: 99999 });
    const row = env.db.prepare("SELECT kind, minutes FROM sessions WHERE item_id = ?").get("it1") as {
      kind: string;
      minutes: number;
    };
    assert.equal(row.kind, "watch");
    assert.equal(Number(row.minutes), 600);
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

test("API：/api/network 返回手机/平板访问入口（局域网地址 + 二维码）", async () => {
  await withApp(async ({ base }) => {
    const r = await fetch(base + "/api/network");
    assert.equal(r.status, 200);
    const d = (await r.json()) as { port: number; urls: string[]; qr: string | null };
    assert.equal(typeof d.port, "number");
    assert.ok(Array.isArray(d.urls), "urls 应为数组");
    for (const u of d.urls) assert.match(u, /^http:\/\/\d+\.\d+\.\d+\.\d+:\d+$/, "应是 http://<局域网IP>:<端口>");
    if (d.urls.length > 0) {
      assert.ok(d.qr && d.qr.startsWith("data:image/png;base64,"), "有局域网地址时应返回二维码 dataURL");
    }
  });
});


test("NAS 自动找回：candidateHosts 是局域网 IPv4、probeTcp 能探端口、未配置时 rediscover 返回 400", async () => {
  await withApp(async ({ base }) => {
    const u = new URL(base);
    assert.equal(await probeTcp(u.hostname, Number(u.port), 800), true, "刚起的测试服务器端口应能探到");
    assert.equal(await probeTcp("127.0.0.1", 1, 400), false, "没人监听的端口应是 false");
    const r = await fetch(base + "/api/nas/rediscover", { method: "POST" });
    assert.equal(r.status, 400, "没配 nas.json → 400");
  });
  const hosts = candidateHosts();
  assert.ok(Array.isArray(hosts), "candidateHosts 返回数组");
  for (const h of hosts.slice(0, 8)) assert.match(h, /^(\d{1,3}\.){3}\d{1,3}$/, "应是 IPv4 地址: " + h);
  assert.ok(hosts.includes("host.docker.internal"), "容器里额外试宿主机地址（host.docker.internal）");
  process.env.NAS_HOSTS = "10.9.8.7";
  assert.ok(candidateHosts().includes("10.9.8.7"), "NAS_HOSTS 环境变量会加进候选");
  delete process.env.NAS_HOSTS;
});
