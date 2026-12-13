/**
 * 文件名解析（纯函数）
 *
 * 约定命名：`系列-级别-序号_书名.<ext>`
 *   raz/B/RAZ-B-12_The-Big-Cat.pdf
 *   ort/L3/ORT-L3-05_Push.pdf
 *   动画/PeppaPig/S01E01_Muddy-Puddles.mp4
 *
 * 音频与绘本用同一个基名时，会被合并到同一个条目（groupKey 相同）。
 */
import type { AssetRole, DraftFile, DraftItem, ItemKind } from "./types.ts";

export interface SeriesRule {
  key: string;
  name: string;
  kw: string[];
}

/** 系列识别规则：从上到下第一个命中的生效（具体 → 泛化） */
export const SERIES_RULES: SeriesRule[] = [
  { key: "raz", name: "RAZ", kw: ["raz", "reading a-z", "readinga-z"] },
  { key: "ort", name: "牛津树", kw: ["牛津树", "oxford reading tree", "biff", "chip", "kipper"] },
  { key: "heinemann", name: "海尼曼", kw: ["海尼曼", "heinemann"] },
  { key: "redrocket", name: "红火箭", kw: ["红火箭", "red rocket"] },
  { key: "bigcat", name: "大猫", kw: ["大猫", "big cat"] },
  { key: "scholastic", name: "学乐", kw: ["学乐", "scholastic", "little readers"] },
  { key: "peppa", name: "小猪佩奇", kw: ["小猪佩奇", "peppa"] },
  { key: "maisy", name: "小鼠波波", kw: ["小鼠波波", "maisy"] },
  { key: "piggie", name: "小猪小象", kw: ["小猪小象", "elephant and piggie", "elephant & piggie"] },
  { key: "flyguy", name: "Fly Guy", kw: ["fly guy", "苍蝇小子"] },
  { key: "petecat", name: "皮特猫", kw: ["皮特猫", "pete the cat"] },
  { key: "winnie", name: "女巫温妮", kw: ["女巫温妮", "winnie the witch"] },
  { key: "frogtoad", name: "青蛙与蟾蜍", kw: ["青蛙与蟾蜍", "frog and toad"] },
  { key: "phonics", name: "自然拼读", kw: ["自然拼读", "phonics", "alphablocks", "字母积木"] },
  { key: "songs", name: "儿歌童谣", kw: ["儿歌", "童谣", "super simple", "cocomelon"] },
];

const ROLE_BY_EXT: Record<string, AssetRole> = {
  pdf: "pdf",
  epub: "pdf",
  mp3: "audio",
  m4a: "audio",
  wav: "audio",
  ogg: "audio",
  mp4: "video",
  m4v: "video",
  webm: "video",
};

const SKIP_EXT = new Set(["ini", "db", "tmp", "jpg", "jpeg", "png", "webp", "srt", "ass", "nfo", "txt"]);

export function extOf(name: string): string {
  const i = name.lastIndexOf(".");
  return i > 0 ? name.slice(i + 1).toLowerCase() : "";
}

export function normalizeText(s: string): string {
  return s
    .toLowerCase()
    .replace(/[\s\-_·,，。、《》〈〉()（）[\]【】{}"'“”‘’!！?？:：;；+＋~～.]/g, "");
}

/** 从文件名/路径识别系列 */
export function detectSeries(text: string): SeriesRule | null {
  const s = text.toLowerCase();

  // 先处理过短的英文缩写：必须是独立片段，避免 report / sort / brazil 误伤
  const seg = (w: string) => new RegExp("(^|[\\s/\\\\\\-_.])" + w + "([\\s/\\\\\\-_.]|$)");
  if (seg("raz").test(s)) return SERIES_RULES.find((r) => r.key === "raz")!;
  if (seg("ort").test(s)) return SERIES_RULES.find((r) => r.key === "ort")!;

  for (const rule of SERIES_RULES) {
    for (const kw of rule.kw) {
      if (s.includes(kw)) return rule;
    }
  }
  return null;
}

/** 识别级别：RAZ B / ORT 3 / 海尼曼 GK */
export function detectLevel(text: string): string | null {
  const s = text;

  // 分隔符里包含 "/"，这样 "raz/B/..." 这种目录结构也能命中
  // 捕获允许带一个数字，才能识别 Z1 / Z2
  const raz = /raz[\s\-_/]*([a-z]{1,2}[0-9]?)(?![a-z0-9])/i.exec(s);
  if (raz) {
    const t = raz[1].toLowerCase();
    if (/^(aa|z1|z2|[a-j])$/.test(t)) return "RAZ " + t.toUpperCase();
  }

  let ort = /牛津树[\s\-_/]*l?(\d{1,2})(?!\d)/i.exec(s);
  if (!ort) ort = /oxford reading tree[\s\-_/]*l?(\d{1,2})(?!\d)/i.exec(s);
  if (!ort) ort = /\bort[\s\-_/]*l?(\d{1,2})(?!\d)/i.exec(s);
  if (ort) return "ORT " + ort[1];

  if (/海尼曼|heinemann/i.test(s)) {
    const g = /\b(gk|g1|g2)\b/i.exec(s);
    if (g) return "海尼曼 " + g[1].toUpperCase();
  }
  return null;
}

/** 识别序号：S01E01 / 第12集 / -12_ / 12. */
export function detectSeq(stem: string): number | null {
  // 后面可能紧跟下划线或中划线，不能用 \b 收尾
  const se = /S(\d{1,2})E(\d{1,3})(?!\d)/i.exec(stem);
  if (se) return Number(se[2]);

  const ep = /第\s*(\d{1,3})\s*[集册课]/i.exec(stem);
  if (ep) return Number(ep[1]);

  // 开头的 "12_" 或 "12-"
  const lead = /^(\d{1,3})[\s\-_.]/.exec(stem);
  if (lead) return Number(lead[1]);

  // 系列-级别-12_ 形式
  const mid = /[-_ ](\d{1,3})[_\- ]/.exec(stem);
  if (mid) return Number(mid[1]);

  return null;
}

/** 清掉系列/级别/序号等装饰，得到可读标题 */
export function cleanTitle(stem: string): string {
  let t = stem;

  // 去掉 RAZ-aa / ORT-L3 这类前缀标记
  t = t.replace(/^(?:raz|ort|heinemann|red[ _-]?rocket|big[ _-]?cat)[\s\-_]*[a-z0-9]{1,2}[\s\-_]*/i, "");
  // 去掉 S01E01（后面可能紧跟下划线，不能用 \b 收尾）
  t = t.replace(/S\d{1,2}E\d{1,3}(?!\d)/gi, "");
  // 去掉 第12集
  t = t.replace(/第\s*\d{1,3}\s*[集册课]/g, "");
  // 去掉残留的纯序号段
  t = t.replace(/^[\d\s\-_]+/, "");
  // 分隔符统一成空格
  t = t.replace(/[_]+/g, " ").replace(/\s*-\s*/g, " ");
  t = t.replace(/\s+/g, " ").trim();

  return t || stem;
}

export interface ParsedFile {
  relPath: string;
  stem: string;
  ext: string;
  role: AssetRole;
  seriesKey: string;
  seriesName: string;
  level: string | null;
  seq: number | null;
  title: string;
  groupKey: string;
}

export function parseFile(relPath: string): ParsedFile | null {
  const name = relPath.replace(/\\/g, "/").split("/").pop() ?? "";
  const ext = extOf(name);
  if (!ext || SKIP_EXT.has(ext)) return null;

  const role = ROLE_BY_EXT[ext];
  if (!role) return null; // 只收 pdf / audio / video

  const stem = name.slice(0, name.length - ext.length - 1);

  // 目录信息也参与系列识别（动画/PeppaPig/x.mp4）
  const dirs = relPath.replace(/\\/g, "/").split("/").slice(0, -1).join("/");
  const series = detectSeries(dirs + " " + name);
  const level = detectLevel(dirs + " " + name);
  const seq = detectSeq(stem);
  const title = cleanTitle(stem);

  // 同一本书的 pdf/mp3 要能合并：用「级别 + 标题」做键
  const groupKey = (level ?? "") + "|" + normalizeText(title);

  return {
    relPath: relPath.replace(/\\/g, "/"),
    stem,
    ext,
    role,
    seriesKey: series?.key ?? "unsorted",
    seriesName: series?.name ?? "未分类",
    level,
    seq,
    title,
    groupKey,
  };
}

const ROLE_PRIORITY: AssetRole[] = ["pdf", "video", "audio", "pointread"];

function kindOfPrimary(role: AssetRole): ItemKind {
  if (role === "pdf") return "book";
  if (role === "video") return "video";
  return "audio";
}

/** 把文件列表合并成草稿条目：同 groupKey 的多个文件 → 一个条目 + 多个载体 */
export function groupDrafts(files: ParsedFile[]): DraftItem[] {
  const map = new Map<string, ParsedFile[]>();
  for (const f of files) {
    const arr = map.get(f.groupKey);
    if (arr) arr.push(f);
    else map.set(f.groupKey, [f]);
  }

  const out: DraftItem[] = [];
  for (const [, group] of map) {
    group.sort((a, b) => ROLE_PRIORITY.indexOf(a.role) - ROLE_PRIORITY.indexOf(b.role));

    const primary = group.find((g) => g.role === "pdf") ?? group.find((g) => g.role === "video") ?? group[0];
    const withSeries = group.find((g) => g.seriesKey !== "unsorted") ?? group[0];

    const draftFiles: DraftFile[] = group.map((g) => ({
      relPath: g.relPath,
      ext: g.ext,
      role: g.role,
      sizeBytes: 0,
    }));

    out.push({
      title: primary.title,
      seriesKey: withSeries.seriesKey,
      seriesName: seriesNameOf(withSeries.seriesKey),
      seq: group.find((g) => g.seq !== null)?.seq ?? null,
      kind: kindOfPrimary(primary.role),
      level: group.find((g) => g.level !== null)?.level ?? null,
      files: draftFiles,
    });
  }

  out.sort((a, b) => {
    if (a.seriesKey !== b.seriesKey) return a.seriesKey.localeCompare(b.seriesKey);
    if (a.level !== b.level) return String(a.level).localeCompare(String(b.level));
    return (a.seq ?? 9999) - (b.seq ?? 9999);
  });

  return out;
}

export function seriesNameOf(key: string): string {
  if (key === "unsorted") return "未分类";
  return SERIES_RULES.find((r) => r.key === key)?.name ?? key;
}
