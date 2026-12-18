import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { DatabaseSync } from "node:sqlite";
import { openDb } from "../src/server/db.ts";
import { classify, detectKind, detectCat, detectLevel } from "../src/shared/classify.ts";
import { DATA } from "../src/shared/data.ts";
import {
  addRoot,
  listRoots,
  removeRoot,
  scanRoot,
  queryResources,
  resourceStats,
  resolveResourceFile,
} from "../src/server/resources.ts";
import { buildCoverage } from "../src/server/coverage.ts";
import { loadNasConfig, parseMultiStatus } from "../src/server/webdav.ts";

function makeEnv(): { root: string; db: DatabaseSync; close: () => void } {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "els-res-"));
  const db = openDb(path.join(root, "data"));
  return {
    root,
    db,
    close() {
      db.close();
      for (let i = 0; i < 5; i++) {
        try {
          fs.rmSync(root, { recursive: true, force: true });
          return;
        } catch {
          /* Windows 句柄延迟 */
        }
      }
    },
  };
}

function put(base: string, rel: string, bytes = 64): void {
  const p = path.join(base, rel);
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, Buffer.alloc(bytes, 7));
}

/* ---------------- 内容库 ---------------- */

test("内容库：v1 的数据集完整迁移", async () => {
  assert.equal(DATA.raz.length, 29, "RAZ 29 级");
  assert.equal(DATA.phonics.length, 7, "拼读 7 阶段");
  assert.equal(DATA.videos.length, 22);
  assert.equal(DATA.audios.length, 21);
  assert.equal(DATA.classics.length, 66);
  assert.equal(DATA.parallel.length, 73, "73 套平行书单");
  assert.equal(DATA.sites.length, 13);
  assert.equal(DATA.tips.length, 10);
  assert.deepEqual(
    DATA.taskTemplates.map((t) => t.id),
    ["listen", "read", "phonics", "speak", "video", "sight"]
  );
});

/* ---------------- 分类规则 ---------------- */

test("分类：扩展名 → 类型", async () => {
  assert.equal(detectKind("mp4", "a"), "video");
  assert.equal(detectKind("mp3", "a"), "audio");
  assert.equal(detectKind("pdf", "a"), "ebook");
  assert.equal(detectKind("zip", "a"), "zip");
  assert.equal(detectKind("dab", "a"), "point");
  assert.equal(detectKind("", "小猪佩奇音频"), "audio", "无扩展名时按关键词猜");
});

test("分类：路径 → 分类", async () => {
  assert.equal(detectCat("raz/B/xxx"), "raz");
  assert.equal(detectCat("牛津树/L3/xxx"), "ort");
  assert.equal(detectCat("动画/PeppaPig/S01E01.mp4"), "peppa");
  assert.equal(detectCat("音频/儿歌/abc.mp3"), "songs");
  assert.equal(detectCat("随便什么"), "other");
});

test("分类：路径 → 级别", async () => {
  assert.equal(detectLevel("raz/B/RAZ-B-01.pdf"), "RAZ B");
  assert.equal(detectLevel("raz/Z2/x.pdf"), "RAZ Z2");
  assert.equal(detectLevel("牛津树/3/Push.pdf"), "ORT 3");
  assert.equal(detectLevel("ORT-5-x.pdf"), "ORT 5");
  assert.equal(detectLevel("海尼曼/G2/x.pdf"), "海尼曼 G2");
  assert.equal(detectLevel("无关文件.pdf"), "");
});

test("分类：一次算出三个维度", async () => {
  const r = classify("英语/音频/牛津树/ORT-3_Push.mp3");
  assert.equal(r.kind, "audio");
  assert.equal(r.cat, "ort");
  assert.equal(r.level, "ORT 3");
});

/* ---------------- 资源根 ---------------- */

test("资源根：添加、列出、删除", async () => {
  const env = makeEnv();
  const media = path.join(env.root, "media");
  fs.mkdirSync(media, { recursive: true });

  try {
    const added = await addRoot(env.db, { name: "我的素材", path: media, kind: "local" });
    assert.equal(added.name, "我的素材");
    assert.equal(added.kind, "local");

    const all = listRoots(env.db);
    assert.equal(all.length, 1);

    assert.equal(removeRoot(env.db, added.id), true);
    assert.equal(listRoots(env.db).length, 0);
  } finally {
    env.close();
  }
});

test("资源根：路径不存在时拒绝", async () => {
  const env = makeEnv();
  try {
    await assert.rejects(() => addRoot(env.db, { path: path.join(env.root, "not-exist") }), /PATH_NOT_FOUND/);
  } finally {
    env.close();
  }
});

/* ---------------- 扫描 ---------------- */

test("扫描：索引文件并自动分类分级", async () => {
  const env = makeEnv();
  const media = path.join(env.root, "media");
  try {
    put(media, "raz/B/RAZ-B-01_My-Cat.pdf", 1024);
    put(media, "raz/B/RAZ-B-02_The-Dog.pdf", 2048);
    put(media, "音频/RAZ-B-01_My-Cat.mp3", 512);
    put(media, "动画/PeppaPig/S01E01_Puddles.mp4", 4096);
    put(media, "牛津树/L3/ORT-L3-05_Push.pdf", 256);
    // 应被跳过
    put(media, "node_modules/junk.pdf");
    put(media, "Thumbs.db");
    put(media, "desktop.ini");

    const root = await addRoot(env.db, { name: "素材", path: media });
    const result = await scanRoot(env.db, root.id);

    assert.equal(result.scanned, 5, "只索引 5 个真实素材");
    assert.equal(result.added, 5);

    const { rows, total } = queryResources(env.db, { limit: 100 });
    assert.equal(total, 5);
    const catSet = new Set(rows.map((r) => r.cat));
    assert.ok(catSet.has("raz"));
    assert.ok(catSet.has("peppa"));
    assert.ok(catSet.has("ort"));

    const mp3 = rows.find((r) => r.ext === "mp3")!;
    assert.equal(mp3.kind, "audio");
    assert.equal(mp3.level, "RAZ B");
    assert.equal(mp3.size_bytes, 512);
  } finally {
    env.close();
  }
});

test("扫描：重复扫描不产生重复数据", async () => {
  const env = makeEnv();
  const media = path.join(env.root, "media");
  try {
    put(media, "raz/B/a.pdf");
    put(media, "raz/B/b.pdf");
    const root = await addRoot(env.db, { name: "素材", path: media });

    await scanRoot(env.db, root.id);
    await scanRoot(env.db, root.id);
    await scanRoot(env.db, root.id);

    assert.equal(resourceStats(env.db).total, 2, "扫描三次仍只有 2 条");
  } finally {
    env.close();
  }
});

test("扫描：文件被删除后索引同步移除", async () => {
  const env = makeEnv();
  const media = path.join(env.root, "media");
  try {
    put(media, "raz/B/a.pdf");
    put(media, "raz/B/b.pdf");
    const root = await addRoot(env.db, { name: "素材", path: media });
    await scanRoot(env.db, root.id);
    assert.equal(resourceStats(env.db).total, 2);

    fs.rmSync(path.join(media, "raz/B/b.pdf"));
    const again = await scanRoot(env.db, root.id);
    assert.equal(again.scanned, 1);
    assert.equal(resourceStats(env.db).total, 1);

    const rootRow = listRoots(env.db)[0];
    assert.equal(rootRow.file_count, 1);
    assert.ok(rootRow.last_scan_at);
  } finally {
    env.close();
  }
});

/* ---------------- 查询 ---------------- */

test("查询：按分类 / 类型 / 级别 / 关键词筛选", async () => {
  const env = makeEnv();
  const media = path.join(env.root, "media");
  try {
    put(media, "raz/B/RAZ-B-01_Cat.pdf");
    put(media, "raz/C/RAZ-C-01_Bear.pdf");
    put(media, "动画/PeppaPig/S01E01.mp4");
    put(media, "音频/儿歌/abc.mp3");
    const root = await addRoot(env.db, { name: "素材", path: media });
    await scanRoot(env.db, root.id);

    assert.equal(queryResources(env.db, { kind: "video" }).total, 1);
    assert.equal(queryResources(env.db, { kind: "audio" }).total, 1);
    assert.equal(queryResources(env.db, { cat: "raz" }).total, 2);
    assert.equal(queryResources(env.db, { level: "RAZ B" }).total, 1);
    assert.equal(queryResources(env.db, { q: "Bear" }).total, 1);
    assert.equal(queryResources(env.db, { rootId: root.id }).total, 4);
    assert.equal(queryResources(env.db, { rootId: "nope" }).total, 0);
  } finally {
    env.close();
  }
});

test("统计：按类型/分类/级别聚合", async () => {
  const env = makeEnv();
  const media = path.join(env.root, "media");
  try {
    put(media, "raz/B/a.pdf", 100);
    put(media, "raz/B/b.pdf", 100);
    put(media, "raz/B/c.mp3", 50);
    const root = await addRoot(env.db, { name: "素材", path: media });
    await scanRoot(env.db, root.id);

    const s = resourceStats(env.db);
    assert.equal(s.total, 3);
    const ebook = s.byKind.find((k) => k.id === "ebook")!;
    assert.equal(ebook.n, 2);
    assert.equal(ebook.bytes, 200);
    assert.equal(s.roots.length, 1);
    assert.equal(s.roots[0].files, 3);
    assert.ok(s.byLevel.find((l) => l.id === "RAZ B"));
  } finally {
    env.close();
  }
});

test("文件定位：能取到磁盘绝对路径", async () => {
  const env = makeEnv();
  const media = path.join(env.root, "media");
  try {
    put(media, "raz/B/a.pdf", 10);
    const root = await addRoot(env.db, { name: "素材", path: media });
    await scanRoot(env.db, root.id);

    const { rows } = queryResources(env.db, {});
    const file = resolveResourceFile(env.db, rows[0].id);
    assert.ok(file, "应能定位到文件");
    assert.equal(file!.source, "local");
    assert.ok(fs.existsSync((file as { absPath: string }).absPath));
    assert.ok((file as { absPath: string }).absPath.startsWith(media));
  } finally {
    env.close();
  }
});

test("覆盖率：无资源时全部未匹配", async () => {
  const env = makeEnv();
  try {
    const c = buildCoverage(env.db);
    assert.equal(c.stats.resources, 0);
    assert.equal(c.stats.catalogOwned, 0);
    assert.equal(c.catalog.length, 73);
    assert.equal(c.classics.length, 66);
  } finally {
    env.close();
  }
});

test("覆盖率：路径里出现书单名即算拥有，括号说明可忽略", async () => {
  const env = makeEnv();
  const media = path.join(env.root, "media");
  try {
    put(media, "分级读物/培生预备级/01.pdf");
    put(media, "动画/小猪佩奇/第 1 集.mp4");
    const root = await addRoot(env.db, { name: "素材", path: media });
    await scanRoot(env.db, root.id);

    const c = buildCoverage(env.db);
    assert.equal(c.stats.resources, 2);
    const pearson = c.catalog.find((x) => x.id === "pearson-pre")!;
    assert.equal(pearson.matched, true, "「培生预备级」应命中书单");
    const peppa = c.catalog.find((x) => x.name.includes("小猪佩奇"));
    if (peppa) assert.equal(peppa.matched, true, "「小猪佩奇（前 4 季）」应命中路径里的「小猪佩奇」");
  } finally {
    env.close();
  }
});

test("覆盖率：按级别汇总文件数", async () => {
  const env = makeEnv();
  const media = path.join(env.root, "media");
  try {
    put(media, "raz/B/a.pdf");
    put(media, "raz/B/b.pdf");
    put(media, "raz/C/c.pdf");
    const root = await addRoot(env.db, { name: "素材", path: media });
    await scanRoot(env.db, root.id);

    const c = buildCoverage(env.db);
    const b = c.byLevel.find((x) => x.level === "RAZ B")!;
    assert.equal(b.files, 2);
    assert.equal(c.byLevel[0].files, 2, "数量最多的级别排第一");
  } finally {
    env.close();
  }
});


test("WebDAV：没有配置文件时给出提示", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "els-nas-"));
  try {
    const r = loadNasConfig(dir);
    assert.equal(r.config, null);
    assert.ok(r.error && r.error.includes("nas.json"));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("WebDAV：配置完整时能读取，去掉末尾斜杠", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "els-nas-"));
  try {
    fs.writeFileSync(
      path.join(dir, "nas.json"),
      JSON.stringify({ url: "http://192.0.2.10:5005/", username: "u", password: "p" })
    );
    const r = loadNasConfig(dir);
    assert.ok(r.config);
    assert.equal(r.config!.url, "http://192.0.2.10:5005");
    assert.equal(r.config!.username, "u");
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("WebDAV：缺字段时报错", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "els-nas-"));
  try {
    fs.writeFileSync(path.join(dir, "nas.json"), JSON.stringify({ url: "http://x:5005" }));
    const r = loadNasConfig(dir);
    assert.equal(r.config, null);
    assert.ok(r.error && r.error.includes("username"));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("WebDAV：能解析 207 Multi-Status（含目录和文件）", () => {
  const xml = `<?xml version="1.0"?>
<D:multistatus xmlns:D="DAV:">
  <D:response>
    <D:href>/RAZ/</D:href>
    <D:propstat><D:prop>
      <D:resourcetype><D:collection/></D:resourcetype>
    </D:prop></D:propstat>
  </D:response>
  <D:response>
    <D:href>/RAZ/ANIMALS%20NAP/</D:href>
    <D:propstat><D:prop>
      <D:resourcetype><D:collection/></D:resourcetype>
    </D:prop></D:propstat>
  </D:response>
  <D:response>
    <D:href>/RAZ/book.pdf</D:href>
    <D:propstat><D:prop>
      <D:getcontentlength>12345</D:getcontentlength>
      <D:getlastmodified>Mon, 01 Dec 2026 10:00:00 GMT</D:getlastmodified>
      <D:resourcetype/>
    </D:prop></D:propstat>
  </D:response>
</D:multistatus>`;

  const entries = parseMultiStatus(xml, "/RAZ");
  // 传了 requestPath 后，目录自身那一条会被过滤掉
  assert.equal(entries.length, 2);

  const book = entries.find((e) => e.name === "book.pdf")!;
  assert.ok(book);
  assert.equal(book.isDir, false);
  assert.equal(book.size, 12345);
  assert.ok(book.mtime && book.mtime > 0);

  const dir = entries.find((e) => e.name === "ANIMALS NAP")!;
  assert.ok(dir, "中文/空格路径要能正确解码");
  assert.equal(dir.isDir, true);
});

test("WebDAV：解析不带命名空间前缀的响应", () => {
  const xml = `<multistatus xmlns="DAV:">
  <response>
    <href>/a.txt</href>
    <propstat><prop><getcontentlength>99</getcontentlength><resourcetype/></prop></propstat>
  </response>
</multistatus>`;
  const entries = parseMultiStatus(xml, "/");
  assert.equal(entries.length, 1);
  assert.equal(entries[0].name, "a.txt");
  assert.equal(entries[0].size, 99);
});

test("WebDAV：文件名里的 & 会被 XML 反转义，路径不能带 &amp;", () => {
  const xml = `<?xml version="1.0"?>
<D:multistatus xmlns:D="DAV:">
  <D:response>
    <D:href>/RAZ/Fr%C3%A8re%20Jacques%20%26amp%3B%20Kids.mp4</D:href>
    <D:propstat><D:prop><D:getcontentlength>100</D:getcontentlength><D:resourcetype/></D:prop></D:propstat>
  </D:response>
</D:multistatus>`;

  const entries = parseMultiStatus(xml, "/RAZ");
  assert.equal(entries.length, 1);
  const p = entries[0].path;
  assert.ok(!p.includes("&amp;"), "路径里不应残留 XML 实体: " + p);
  assert.ok(p.includes("&"), "& 应被正确解码: " + p);
  assert.ok(p.includes("Frère"), "URL 编码应被解码: " + p);
});

test("WebDAV：返回绝对路径，递归时可直接使用", () => {
  const xml = `<multistatus xmlns="DAV:">
  <response><href>/a/b/</href><propstat><prop><resourcetype><collection/></resourcetype></prop></propstat></response>
</multistatus>`;
  const entries = parseMultiStatus(xml, "/a");
  assert.equal(entries[0].path, "/a/b", "必须是完整绝对路径");
  assert.equal(entries[0].isDir, true);
});

test("WebDAV：解析带服务器路径前缀的 href", () => {
  const xml = `<multistatus xmlns="DAV:">
  <response><href>/dav/x.txt</href><propstat><prop><getcontentlength>5</getcontentlength><resourcetype/></prop></propstat></response>
</multistatus>`;
  const entries = parseMultiStatus(xml, "/dav", { urlPrefix: "/dav" });
  assert.equal(entries[0].path, "/x.txt");
});
