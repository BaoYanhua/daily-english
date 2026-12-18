/**
 * 把「其他资源里的绘本 PDF」接进书架（items / books / assets）。
 *
 * 分三类（写进 series.kind，书架按类目分 tab）：
 *   动画绘本 —— littlefox 制作绘本 / 小猪佩奇 / 卡由 / 布鲁伊 / 神奇校车 / 西游记 / 朵拉 / 蓝色小考拉 / 小鼠波波 / 波西和皮普 / Yakka Dee
 *   分级读物 —— Wonders Leveled Readers / 加州科学分级阅读（SAZ）
 *   教材     —— Wonders Big Book / Reading Writing Workshop / Literature Anthology
 *
 * littlefox 的「制作绘本」还和动画集一一对应 → 写 book_resource_link（动画集上的「📖 绘本」入口）
 *
 * 用法:
 *   node scripts/import-picture-books.ts           # 只看统计（dry-run）
 *   node scripts/import-picture-books.ts --apply   # 写库
 */
import path from "node:path";
import { createHash } from "node:crypto";
import { openDb } from "../src/server/db.ts";
import { loadNasConfig } from "../src/server/webdav.ts";

const apply = process.argv.includes("--apply");
const dataDir = path.resolve(import.meta.dirname, "../data");
const db = openDb(dataDir);

// 资料根目录跟 NAS 账号绑定 → 从 data/nas.json 的 root 读（不入库）
const { config: nas } = loadNasConfig(dataDir);
if (!nas?.root) {
  console.error("data/nas.json 里缺 root（资料根目录）");
  process.exit(1);
}
const NAS_PREFIX = nas.root + "/";
const sha = (s: string) => createHash("sha1").update(s).digest("hex").slice(0, 12);
const baseOf = (rel: string) => (rel.split("/").pop() ?? "").replace(/\.[a-z0-9]{2,4}$/i, "");
const baseKey = (rel: string) => baseOf(rel).trim().toLowerCase();

/** 通用标题清理：下划线→空格、去开头序号 */
function cleanTitle(base: string): string {
  let t = base
    .replace(/\u3000/g, " ")
    .replace(/_+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  t = t.replace(/^0\d{1,2}[\.\-\s]+/, ""); // 001. / 01_
  t = t.replace(/^\d{3}[\.\-\s]+/, ""); // 108 The Monkey
  return t || base;
}

function gradeOf(rel: string): string | null {
  const m = /\b(G[Kk]|G\s*[1-6])(?=[\.\s级，,]|$)/.exec(rel);
  if (!m) return null;
  return m[1].toUpperCase().replace(/\s+/g, "");
}

function littlefoxLevel(rel: string): string | null {
  const m = /Level\s*(\d+)/i.exec(rel);
  return m ? "L" + m[1] : null;
}

function sazLevel(rel: string): string | null {
  return gradeOf(rel);
}

function wondersLevel(rel: string): string | null {
  return gradeOf(rel);
}

function wondersLrTitle(rel: string): string {
  const base = baseOf(rel);
  if (/^\d+$/.test(base)) {
    const parts = rel.split("/");
    const parent = parts[parts.length - 2] ?? "";
    // "G1.Leveled Readers.Approaching level" → "Approaching level"
    const short = parent.replace(/^G\d+\.?\s*Leveled Readers\.?\s*/i, "").trim() || parent;
    const lv = gradeOf(rel) ?? "";
    return (lv + " " + short + " · " + base).replace(/\s+/g, " ").trim();
  }
  return cleanTitle(base);
}

interface Def {
  key: string;
  name: string;
  kind: "动画绘本" | "分级读物" | "教材";
  where: string;
  level?: (rel: string) => string | null;
  title?: (rel: string) => string;
}

const DEFS: Def[] = [
  /* ---------------- 动画绘本 ---------------- */
  {
    key: "littlefox",
    name: "littlefox 绘本",
    kind: "动画绘本",
    where: "series='littlefox' AND kind='ebook' AND (rel_path LIKE '%绘本%' OR rel_path LIKE '%故事书%')",
    level: littlefoxLevel,
  },
  {
    key: "peppa",
    name: "小猪佩奇 绘本",
    kind: "动画绘本",
    where: "series='peppa' AND kind='ebook' AND rel_path LIKE '%绘本%' AND rel_path NOT LIKE '%家长手册%'",
  },
  {
    key: "caillou",
    name: "卡由 绘本",
    kind: "动画绘本",
    where: "series='caillou' AND kind='ebook' AND rel_path LIKE '%绘本%'",
    title: (rel) => "Caillou " + baseOf(rel),
  },
  {
    key: "bluey",
    name: "布鲁伊 绘本",
    kind: "动画绘本",
    where: "series='bluey' AND kind='ebook' AND rel_path LIKE '%绘本%'",
    title: (rel) => baseOf(rel).replace(/\s+$/, "").replace(/\./g, " ").replace(/\s+/g, " ").trim(),
  },
  {
    key: "magic-school-bus",
    name: "神奇校车 绘本",
    kind: "动画绘本",
    where: "series='magic-school-bus' AND kind='ebook' AND rel_path LIKE '%绘本%'",
  },
  {
    key: "journey-west",
    name: "西游记 绘本",
    kind: "动画绘本",
    where: "series='journey-west' AND kind='ebook' AND rel_path LIKE '%故事书%'",
  },
  {
    key: "dora",
    name: "爱探险的朵拉 绘本",
    kind: "动画绘本",
    where: "series='dora' AND kind='ebook' AND rel_path LIKE '%绘本%'",
  },
  {
    key: "penelope",
    name: "蓝色小考拉 绘本",
    kind: "动画绘本",
    where: "series='penelope' AND kind='ebook'",
  },
  {
    key: "maisy",
    name: "小鼠波波 绘本",
    kind: "动画绘本",
    where: "series='maisy' AND kind='ebook' AND rel_path LIKE '%绘本%'",
  },
  {
    key: "pip-posy",
    name: "波西和皮普 绘本",
    kind: "动画绘本",
    where: "series='pip-posy' AND kind='ebook' AND rel_path LIKE '%绘本%'",
  },
  {
    key: "yakka-dee",
    name: "Yakka Dee 绘本",
    kind: "动画绘本",
    where: "series='yakka-dee' AND kind='ebook' AND rel_path LIKE '%绘本%'",
    title: (rel) => baseOf(rel).replace(/_/g, " ").replace(/\s*绘本\s*$/, "").trim(),
  },

  /* ---------------- 分级读物 ---------------- */
  {
    key: "wonders-lr",
    name: "Wonders 分级读物",
    kind: "分级读物",
    where: "series='wonders' AND kind='ebook' AND rel_path LIKE '%Leveled Readers%'",
    level: wondersLevel,
    title: wondersLrTitle,
  },
  {
    key: "saz",
    name: "加州科学分级阅读",
    kind: "分级读物",
    where: "series='saz' AND kind='ebook'",
    level: sazLevel,
  },

  /* ---------------- 教材 ---------------- */
  {
    key: "wonders-bigbook",
    name: "Wonders Big Book 绘本",
    kind: "教材",
    where: "series='wonders' AND kind='ebook' AND rel_path LIKE '%Big Book%'",
    level: wondersLevel,
    title: (rel) => cleanTitle(baseOf(rel)),
  },
  {
    key: "wonders-rw",
    name: "Wonders 主教材 ReadWrite",
    kind: "教材",
    where: "series='wonders' AND kind='ebook' AND rel_path LIKE '%Reading Writing Workshop%'",
    level: wondersLevel,
  },
  {
    key: "wonders-la",
    name: "Wonders 文学赏析",
    kind: "教材",
    where: "series='wonders' AND kind='ebook' AND rel_path LIKE '%Literature Anthology%'",
    level: wondersLevel,
  },
];

const child = db.prepare("SELECT id FROM children LIMIT 1").get() as { id: string } | undefined;
if (!child) {
  console.error("没有孩子档案（children 为空），先跑服务建一个");
  process.exit(1);
}

/* ---------------- 收集 ---------------- */

const picked: Array<{ def: Def; rel: string; size: number; level: string | null; title: string }> = [];
for (const def of DEFS) {
  const rows = db
    .prepare(`SELECT rel_path, size_bytes FROM resources WHERE ${def.where} ORDER BY rel_path`)
    .all() as Array<{ rel_path: string; size_bytes: number }>;
  for (const r of rows) {
    picked.push({
      def,
      rel: r.rel_path,
      size: r.size_bytes,
      level: def.level ? def.level(r.rel_path) : null,
      title: def.title ? def.title(r.rel_path) : cleanTitle(baseOf(r.rel_path)),
    });
  }
}

console.log("准备导入 " + picked.length + " 本：");
const byDef = new Map<string, number>();
for (const p of picked) byDef.set(p.def.key, (byDef.get(p.def.key) ?? 0) + 1);
for (const d of DEFS) console.log("  " + String(byDef.get(d.key) ?? 0).padStart(5) + "  [" + d.kind + "] " + d.name);

/* ---------------- littlefox 绘本 ↔ 动画集 ---------------- */

// 动画集资源：littlefox en-sub 视频（同名的 内置字幕版优先）
const lfVideos = db
  .prepare(
    "SELECT id, rel_path FROM resources WHERE series='littlefox' AND kind='video' AND variant='en-sub' AND rel_path LIKE '%内置字幕版%'"
  )
  .all() as Array<{ id: string; rel_path: string }>;
const lfVideoByKey = new Map<string, string>();
for (const v of lfVideos) lfVideoByKey.set(baseKey(v.rel_path), v.id);
// 有些部可能只有外挂字幕版 → 补上
const lfAllVideos = db
  .prepare("SELECT id, rel_path FROM resources WHERE series='littlefox' AND kind='video' AND variant='en-sub'")
  .all() as Array<{ id: string; rel_path: string }>;
for (const v of lfAllVideos) {
  const k = baseKey(v.rel_path);
  if (!lfVideoByKey.has(k)) lfVideoByKey.set(k, v.id);
}

let lfMatched = 0;
const links: Array<{ resourceId: string; itemId: string }> = [];
const lfBooks = picked.filter((p) => p.def.key === "littlefox");
for (const b of lfBooks) {
  const rid = lfVideoByKey.get(baseKey(b.rel));
  if (rid) {
    lfMatched++;
    links.push({ resourceId: rid, itemId: "it_pb_" + sha(b.rel) });
  }
}
console.log("\nlittlefox 绘本 " + lfBooks.length + " 本，能对上动画集的 " + lfMatched + " 本");

if (!apply) {
  console.log("\n（dry-run，没写库；加 --apply 才写）");
  console.log("样例标题:");
  for (const k of ["littlefox", "peppa", "caillou", "bluey", "wonders-lr", "wonders-bigbook", "journey-west", "penelope"]) {
    const s = picked.find((p) => p.def.key === k);
    if (s) console.log("  [" + k + "] " + s.title + "  | level=" + (s.level ?? "-"));
  }
  db.close();
  process.exit(0);
}

/* ---------------- 写库 ---------------- */

const insSeries = db.prepare(
  `INSERT INTO series (id, name, kind) VALUES (?, ?, ?)
   ON CONFLICT(id) DO UPDATE SET name = excluded.name, kind = excluded.kind`
);
const insItem = db.prepare(
  `INSERT INTO items (id, series_id, title, seq, kind, level) VALUES (?, ?, ?, ?, 'book', ?)
   ON CONFLICT(id) DO UPDATE SET series_id = excluded.series_id, title = excluded.title, seq = excluded.seq, level = excluded.level`
);
const insAsset = db.prepare(
  `INSERT INTO assets (id, item_id, rel_path, mime, size_bytes, role, source) VALUES (?, ?, ?, 'application/pdf', ?, 'book', 'webdav')
   ON CONFLICT(id) DO UPDATE SET item_id = excluded.item_id, rel_path = excluded.rel_path, size_bytes = excluded.size_bytes, role = 'book', source = 'webdav'`
);
const insBook = db.prepare(
  `INSERT INTO books (id, child_id, title, level, target_reads, mastered, item_id) VALUES (?, ?, ?, ?, 3, 0, ?)
   ON CONFLICT(id) DO UPDATE SET title = excluded.title, level = excluded.level`
);
const insLink = db.prepare("INSERT OR IGNORE INTO book_resource_link (resource_id, item_id) VALUES (?, ?)");

db.exec("BEGIN");
try {
  for (const def of DEFS) {
    insSeries.run("ser_pb_" + def.key, def.name, def.kind);
  }
  let seq = 0;
  let lastKey = "";
  for (const p of picked) {
    if (p.def.key !== lastKey) {
      seq = 0;
      lastKey = p.def.key;
    }
    const itemId = "it_pb_" + sha(p.rel);
    insItem.run(itemId, "ser_pb_" + p.def.key, p.title, ++seq, p.level);
    insAsset.run("as_pb_" + sha(p.rel), itemId, NAS_PREFIX + p.rel, p.size);
    insBook.run("bk_" + itemId, child.id, p.title, p.level, itemId);
  }
  for (const l of links) insLink.run(l.resourceId, l.itemId);
  db.exec("COMMIT");
} catch (e) {
  db.exec("ROLLBACK");
  throw e;
}

console.log("\n写入完成：items/books/assets " + picked.length + " 条，link " + links.length + " 条");
db.close();
