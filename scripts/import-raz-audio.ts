/**
 * 把 RAZ 的配套音频挂到对应的书上。
 *
 * 音频包解压后是「一级别一个文件夹 + 每本书一个 mp3」：
 *   RAZ/audio/RAZ图书音频文件/i/A Broken Leg for Bonk.mp3
 *   RAZ/audio/AA音频连读/01 Funny Cat.mp3
 *
 * 这里按「级别 + 书名」把 mp3 匹配到 items，作为 role=audio 的载体挂上去，
 * 这样「听一本」任务和跟读页才有音频可用。
 */
import fs from "node:fs";
import { createHash } from "node:crypto";
import path from "node:path";
import { openDb } from "../src/server/db.ts";

const args = process.argv.slice(2);
const opt = (name: string): string | undefined => {
  const i = args.indexOf("--" + name);
  return i >= 0 ? args[i + 1] : undefined;
};

const audioDir = path.resolve(opt("dir") ?? "D:\\英语资料\\RAZ\\audio");
const mediaRoot = path.resolve(opt("media-root") ?? "D:\\英语资料");
const dataDir = opt("data") ?? path.resolve(import.meta.dirname, "../data");
const dry = args.includes("--dry");

/** 书名归一化：小写、去标点、去序号 */
function normTitle(s: string): string {
  return s
    .toLowerCase()
    .replace(/\.(mp3|m4a|wav)$/i, "")
    .replace(/^\d+[.\s_-]*/, "")
    .replace(/[【】\[\]()（）'’"“”]/g, " ")
    .replace(/[^a-z0-9\u4e00-\u9fa5]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * 从路径或文件名推断级别。
 * 包里的目录名编码很乱（有 GBK 有 UTF-8），所以两条路都走：
 *   1) 目录名像 i / aa / z1 这种单级别
 *   2) 目录名里带「AA新增原音频」「A音频连读」这种
 *   3) 文件名前缀像 AA90-xxx / A91-xxx / B96-xxx
 */
function levelFromPath(rel: string): string | null {
  const parts = rel.split("/");

  // 1) 单字母级别目录
  for (const p of parts.slice(0, -1)) {
    const s = p.trim();
    if (/^(aa|z1|z2|[a-z])$/i.test(s)) return "RAZ " + s.toUpperCase();
  }

  // 2) 目录名里的级别关键词
  for (const p of parts.slice(0, -1)) {
    const m = /(aa|z1|z2|[a-z])\s*(?:新增)?\s*音频/i.exec(p);
    if (m) return "RAZ " + m[1].toUpperCase();
    const m2 = /^(?:\d+[-_\s]*)?(aa|z1|z2|[a-z])\s*(?:\+|\d)/i.exec(p);
    if (m2) return "RAZ " + m2[1].toUpperCase();
  }

  // 3) 文件名前缀：AA90 The bookstore / A91-This Looks
  const base = parts[parts.length - 1] ?? "";
  const m = /^(aa|z1|z2|[a-z])\s*\d+[-\s]/i.exec(base);
  if (m) return "RAZ " + m[1].toUpperCase();

  return null;
}

/** 递归收集 mp3 */
function walk(dir: string, base: string, out: string[]): void {
  let ents: fs.Dirent[];
  try {
    ents = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return;
  }
  for (const e of ents) {
    const abs = path.join(dir, e.name);
    if (e.isDirectory()) walk(abs, base, out);
    else if (/\.(mp3|m4a)$/i.test(e.name)) out.push(path.relative(base, abs).replace(/\\/g, "/"));
  }
}

if (!fs.existsSync(audioDir)) {
  console.error("找不到音频目录: " + audioDir);
  process.exit(1);
}

const files: string[] = [];
walk(audioDir, audioDir, files);
console.log("");
console.log("  音频目录: " + audioDir);
console.log("  找到 " + files.length + " 个音频文件");
console.log("");

const db = openDb(dataDir);

// 现有书目：level + 归一化标题 → itemId
const items = db
  .prepare("SELECT i.id, i.title, i.level FROM items i JOIN series s ON s.id = i.series_id WHERE s.name = 'RAZ'")
  .all() as Array<{ id: string; title: string; level: string | null }>;

const byLevelTitle = new Map<string, { id: string; title: string }>();
const byTitle = new Map<string, { id: string; title: string; level: string | null }>();

for (const it of items) {
  const n = normTitle(it.title);
  byLevelTitle.set((it.level ?? "") + "|" + n, { id: it.id, title: it.title });
  if (!byTitle.has(n)) byTitle.set(n, { id: it.id, title: it.title, level: it.level });
}

console.log("  书库里有 " + items.length + " 本 RAZ");

const insAsset = db.prepare(
  `INSERT INTO assets (id, item_id, rel_path, mime, size_bytes, role, source)
   VALUES (?, ?, ?, 'audio/mpeg', ?, 'audio', 'local')
   ON CONFLICT(item_id, rel_path) DO UPDATE SET size_bytes = excluded.size_bytes, role = 'audio'`
);
const existsAsset = db.prepare("SELECT 1 AS x FROM assets WHERE item_id = ? AND rel_path = ?");

let matched = 0;
let byExact = 0;
let byTitleOnly = 0;
let unmatched = 0;
const unmatchedSamples: string[] = [];
const usedLevels = new Set<string>();

db.exec("BEGIN");
try {
  for (const rel of files) {
    const level = levelFromPath(rel);
    if (level) usedLevels.add(level);

    const base = path.basename(rel).replace(/\.(mp3|m4a)$/i, "");
    const n = normTitle(base);

    // 先按「级别 + 书名」精确匹配，不行再只按书名（书名在 RAZ 里很少重名）
    let hit = level ? byLevelTitle.get(level + "|" + n) : undefined;
    let how = "exact";
    if (!hit) {
      const t = byTitle.get(n);
      if (t) {
        hit = { id: t.id, title: t.title };
        how = "title";
      }
    }

    if (!hit) {
      unmatched++;
      if (unmatchedSamples.length < 10) unmatchedSamples.push(level + " / " + base);
      continue;
    }

    const relPath = path.relative(mediaRoot, path.join(audioDir, rel)).replace(/\\/g, "/");
    if (dry) {
      matched++;
      if (how === "exact") byExact++;
      else byTitleOnly++;
      continue;
    }

    let size = 0;
    try {
      size = fs.statSync(path.join(audioDir, rel)).size;
    } catch {
      /* ignore */
    }
    // 用 sha1 生成稳定 id；同一本书同一个文件重复导入时会命中 existsAsset 跳过
    const id = "as_audio_" + createHash("sha1").update(relPath).digest("hex").slice(0, 18);
    if (existsAsset.get(hit.id, relPath)) continue;
    try {
      insAsset.run(id, hit.id, relPath, size);
    } catch {
      // 同一个音频被匹配到两本书，或者 id 冲突：跳过，不影响其它
      continue;
    }
    matched++;
    if (how === "exact") byExact++;
    else byTitleOnly++;
  }
  db.exec("COMMIT");
} catch (e) {
  db.exec("ROLLBACK");
  throw e;
}

db.close();

console.log("");
console.log("  匹配成功: " + matched + " 个（级别+书名精确 " + byExact + "，仅书名 " + byTitleOnly + "）");
console.log("  未匹配:   " + unmatched + " 个");
if (unmatchedSamples.length) {
  console.log("  未匹配示例:");
  for (const s of unmatchedSamples) console.log("    " + s);
}
console.log("  涉及级别: " + [...usedLevels].sort().join(" "));
console.log("");
