/**
 * NAS 资源分类（2026-12-18 重扫用）。
 *
 * NAS 更新后变成了「英文动画/01 零基础…04 专业拓展」的四档结构，
 * 又多了 littlefox / 小猪佩奇 / 神奇校车 / Peekaboo / I Can Read 等一大批东西。
 * 旧的 detectCollection 只认 6 个体系，按新路径几乎全归到「其他」。
 *
 * 这里按五个维度分类，写进 resources 表的 6 个新字段：
 *   purpose   用途：分级阅读 / 自然拼读 / 动画 / 儿歌 / 科普 / 教材 / 家长资料 / 配套材料 / 其他
 *   series    系列 id：raz / ort / opw / wonders / littlefox / peppa …
 *   seriesName 系列展示名
 *   tier      动画档位：01 / 02 / 03 / 04 / extra（单列：儿歌低幼）
 *   variant   版本：en-sub 英文字幕 / bilingual 中英双语 / no-sub 无字幕 / zh 中文或其它语言 / audio / doc / sub / archive / other
 *   difficulty 难度：RAZ B / ORT 3 / OPW 1 / L1 / GK / ICR 0 …
 */

export interface ResourceClass {
  purpose: string;
  series: string;
  seriesName: string;
  tier: string | null;
  variant: string;
  difficulty: string | null;
}

/* ---------------- 动画档位 ---------------- */

export interface AnimTier {
  id: string;
  name: string;
  desc: string;
}

export const ANIM_TIERS: AnimTier[] = [
  { id: "01", name: "01 零基础", desc: "零基础 · 刚启蒙" },
  { id: "02", name: "02 幼小衔接", desc: "幼小衔接 · 有一点基础" },
  { id: "03", name: "03 进阶理解", desc: "进阶理解 · 能听懂小故事" },
  { id: "04", name: "04 专业拓展", desc: "专业拓展 · 学科 / 长片" },
  { id: "extra", name: "儿歌 · 低幼", desc: "儿歌、低幼启蒙动画" },
];

/* ---------------- 变体（字幕 / 语言 / 载体） ---------------- */

const VIDEO_EXT = new Set(["mp4", "mkv", "avi", "rmvb", "mov", "wmv", "flv", "webm", "m4v", "ts", "mpg"]);
const AUDIO_EXT = new Set(["mp3", "m4a", "wav", "aac", "flac", "ogg", "wma", "opus", "amr"]);
const DOC_EXT = new Set(["pdf", "epub", "mobi", "doc", "docx", "ppt", "pptx", "xls", "xlsx", "txt", "csv", "jpg", "jpeg", "png", "gif", "webp"]);
const SUB_EXT = new Set(["srt", "ass", "vtt", "lrc"]);
const ARCHIVE_EXT = new Set(["zip", "rar", "7z", "tar", "gz", "bz2"]);

export function isVideoExt(ext: string): boolean {
  return VIDEO_EXT.has(ext.toLowerCase());
}

/** 从路径文字判断「版本」 */
export function detectVariant(relPath: string, ext: string): string {
  const e = (ext || "").toLowerCase();
  if (VIDEO_EXT.has(e)) {
    const t = relPath;
    if (/中英双|中英字幕|中英双语|双语字幕|中英对照|中英文字幕|中英文/.test(t)) return "bilingual";
    if (/中文字幕|中文视频|中文版|中文配音|国语|粤语|台配|普通话|俄语|韩语|日语|法语|西语/.test(t)) return "zh";
    if (/无字幕/.test(t)) return "no-sub";
    if (/英文字幕|英语字幕|英文字幕版|内嵌英文字幕|外挂英文字幕|英文版|英语版|英文视频|英语视频|内置字幕|外挂字幕|字幕版/.test(t)) return "en-sub";
    return "other";
  }
  if (AUDIO_EXT.has(e)) return "audio";
  if (DOC_EXT.has(e)) return "doc";
  if (SUB_EXT.has(e)) return "sub";
  if (ARCHIVE_EXT.has(e)) return "archive";
  return "other";
}

export const VARIANT_LABEL: Record<string, string> = {
  "en-sub": "英语原声 · 英文字幕",
  bilingual: "英语原声 · 中英双语字幕",
  "no-sub": "英语原声 · 无字幕",
  zh: "中文 / 其他语言",
  audio: "音频",
  doc: "文档 / 绘本",
  sub: "字幕文件",
  archive: "压缩包",
  other: "其它视频",
};

/* ---------------- 动画系列表 ---------------- */

interface SeriesDef {
  test: RegExp;
  id: string;
  name: string;
}

const ANIM_SERIES: SeriesDef[] = [
  { test: /^wow\s*english/i, id: "wow-english", name: "Wow English" },
  { test: /^yakka\s*dee/i, id: "yakka-dee", name: "Yakka Dee" },
  { test: /big\s*muzzy/i, id: "big-muzzy", name: "Big Muzzy" },
  { test: /little\s*fox/i, id: "littlefox", name: "littlefox" },
  { test: /小鼠波波|maisy/i, id: "maisy", name: "小鼠波波" },
  { test: /didi\s*day|迪迪狗/i, id: "didi-day", name: "迪迪狗的一天" },
  { test: /小猪佩奇|peppa/i, id: "peppa", name: "小猪佩奇" },
  { test: /蓝色小考拉|penelope/i, id: "penelope", name: "蓝色小考拉" },
  { test: /动物王国/, id: "animal-kingdom", name: "动物王国大冒险" },
  { test: /神奇校车|magic\s*school\s*bus/i, id: "magic-school-bus", name: "神奇校车" },
  { test: /米奇妙妙屋|mickey/i, id: "mickey", name: "米奇妙妙屋" },
  { test: /布鲁伊|bluey/i, id: "bluey", name: "布鲁伊" },
  { test: /卡由|caillou/i, id: "caillou", name: "卡由" },
  { test: /朵拉|dora/i, id: "dora", name: "爱探险的朵拉" },
  { test: /波西和皮普/, id: "pip-posy", name: "波西和皮普" },
  { test: /螺丝钉|fixies/i, id: "fixies", name: "螺丝钉 the Fixies" },
  { test: /duggee/i, id: "hey-duggee", name: "Hey Duggee" },
  { test: /西游记|journey[\s-]*to[\s-]*the[\s-]*west/i, id: "journey-west", name: "西游记 Journey to the West" },
  { test: /cocomelon/i, id: "cocomelon", name: "Cocomelon 儿歌" },
  { test: /词汇妙趣国/, id: "vocab-land", name: "词汇妙趣国" },
  { test: /古力小超人/, id: "guli", name: "古力小超人" },
];

/* ---------------- 小工具 ---------------- */

/** 自然序排序用：把名字里的数字抽出来 */
export function naturalKey(s: string): string {
  return s.replace(/\d+/g, (d) => d.padStart(6, "0")).toLowerCase();
}

function normTok(t: string): string | null {
  const s = t.trim();
  if (!s) return null;
  if (/^z\s*1$/i.test(s)) return "Z1";
  if (/^z\s*2$/i.test(s)) return "Z2";
  if (/^[a-z]{1,2}$/i.test(s)) return s.toUpperCase();
  return null;
}

/** RAZ 级别：从目录名/文件名里认 AA..Z2 */
export function razDifficulty(relPath: string): string | null {
  const segs = relPath.replace(/\\/g, "/").split("/");
  for (let i = segs.length - 1; i >= 0; i--) {
    const seg = segs[i];
    // "AA级" / "AA级视频（97本）" / "V级别.zip" / "Aa级别.zip" / "H级-视频（80本）"
    let m = /^([A-Za-z]{1,2})\s*级/.exec(seg);
    if (m) {
      const t = normTok(m[1]);
      if (t) return "RAZ " + t;
    }
    // "AA 93+2+4-2019-02.zip" / "Z 2 94.zip" / "Z  82+4.zip"
    m = /^([A-Za-z]{1,2})(?:\s+([12])(?![0-9]))?(?=\s|$|[._-])/.exec(seg);
    if (m && /^[A-Za-z]{1,2}$/.test(m[1])) {
      const base = m[1];
      if (m[2] && /^z$/i.test(base)) return "RAZ Z" + m[2];
      const t = normTok(base);
      if (t) return "RAZ " + t;
    }
  }
  return null;
}

export function ortLevelOf(relPath: string): string | null {
  const m = /牛津树\s*(\d+)(?:\s*\+\s*至\s*(\d+))?\s*阶/.exec(relPath);
  if (!m) return null;
  return m[2] ? `ORT ${m[1]}+至${m[2]}` : `ORT ${m[1]}`;
}

/* ---------------- 英文动画 ---------------- */

function classifyAnimation(p: string, variant: string): ResourceClass {
  const rest = p.slice("英文动画/".length);
  const parts = rest.split("/");
  const first = parts[0] ?? "";

  let tier: string;
  let showDir: string;
  let inner: string;

  if (/^0[1-4]/.test(first)) {
    tier = first.slice(0, 2);
    // 02 幼小衔接（3部）/幼小衔接3部/littlefox（新）/…
    if (/幼小衔接3部/.test(parts[1] ?? "")) {
      showDir = parts[2] ?? "";
      inner = parts.slice(3).join("/");
    } else {
      showDir = parts[1] ?? "";
      inner = parts.slice(2).join("/");
    }
  } else {
    tier = "extra";
    showDir = first;
    inner = parts.slice(1).join("/");
  }

  const def = ANIM_SERIES.find((s) => s.test.test(showDir));
  const series = def?.id ?? "anim-" + showDir;
  const seriesName = def?.name ?? showDir.replace(/^\d+[-.\s]*/, "").replace(/【.*?】/g, "").trim();

  let difficulty: string | null = null;
  if (series === "littlefox") {
    const m = /Level\s*(\d)/i.exec(inner);
    if (m) difficulty = "L" + m[1];
  }

  // 单列的 Cocomelon 原来按主题分（"01. Kids Songs…" → 主题 01），保持这个分组
  if (series === "cocomelon") {
    const m = /^(\d{2})[.\s]/.exec(inner);
    if (m) difficulty = "主题 " + m[1];
  }
  if (series === "animal-kingdom") {
    // 旧库里动物王国有「英语字幕版 / 中文字幕 翻译版」两组；这里让组名保留在原路径里即可
  }

  let purpose = "动画";
  if (series === "cocomelon") purpose = "儿歌";

  return { purpose, series, seriesName, tier, variant, difficulty };
}

/* ---------------- 非动画 ---------------- */

function classifyOrt(p: string, variant: string): ResourceClass {
  const isRef = p.includes("课程配套资料");
  return {
    purpose: isRef ? "配套材料" : "分级阅读",
    series: "ort",
    seriesName: "牛津树",
    tier: null,
    variant,
    difficulty: ortLevelOf(p),
  };
}

function classifyRaz(p: string, variant: string): ResourceClass {
  const sub = p.split("/")[1] ?? "";
  const isBookOrVideo = sub === "RAZ 2000册" || sub === "RAZ视频全套";
  return {
    purpose: isBookOrVideo ? "分级阅读" : "配套材料",
    series: "raz",
    seriesName: "RAZ",
    tier: null,
    variant,
    difficulty: razDifficulty(p),
  };
}

function classifyWonders(p: string, variant: string): ResourceClass {
  if (p.includes("加州科学")) {
    const m = /(G[Kk]|G\s*[1-6])\s*级/.exec(p);
    return {
      purpose: "科普",
      series: "saz",
      seriesName: "加州科学分级阅读",
      tier: null,
      variant,
      difficulty: m ? m[1].toUpperCase().replace(/\s+/g, "") : null,
    };
  }
  const segs = p.split("/");
  let difficulty: string | null = null;
  for (const s of segs) {
    const m = /^(GK|G\s*[1-6])\b/i.exec(s.trim());
    if (m) {
      difficulty = m[1].toUpperCase().replace(/\s+/g, "");
      break;
    }
    const m2 = /(G[Kk]|G\s*[1-6])\s*(?:年级|幼儿园)?/.exec(s);
    if (m2) {
      difficulty = m2[1].toUpperCase().replace(/\s+/g, "");
      break;
    }
  }
  return { purpose: "教材", series: "wonders", seriesName: "Wonders", tier: null, variant, difficulty };
}

function classifyOpw(p: string, variant: string): ResourceClass {
  const m = /Oxford Phonics World\/(\d)/.exec(p);
  return {
    purpose: "自然拼读",
    series: "opw",
    seriesName: "Oxford Phonics World",
    tier: null,
    variant,
    difficulty: m ? "OPW " + m[1] : null,
  };
}

function classifyPeekaboo(p: string, variant: string): ResourceClass {
  const isSong = /Nursery rhymes|字母歌/i.test(p);
  return {
    purpose: isSong ? "儿歌" : "科普",
    series: "peekaboo",
    seriesName: "Peekaboo 百诺博士",
    tier: null,
    variant,
    difficulty: null,
  };
}

function classifyEnglishBooks(p: string, variant: string): ResourceClass {
  if (p.includes("I can read") || p.includes("I Can Read")) {
    const m = /I\s*Can\s*Read\s*(\d)/i.exec(p);
    return {
      purpose: "分级阅读",
      series: "icr",
      seriesName: "I Can Read",
      tier: null,
      variant,
      difficulty: m ? "ICR " + m[1] : null,
    };
  }
  if (p.includes("鸡娃必备")) {
    return { purpose: "家长资料", series: "parent", seriesName: "家长资料", tier: null, variant, difficulty: null };
  }
  if (p.includes("Science A-Z")) {
    return { purpose: "科普", series: "science-az", seriesName: "Science A-Z", tier: null, variant, difficulty: null };
  }
  return { purpose: "其他", series: "other", seriesName: "其他", tier: null, variant, difficulty: null };
}

/* ---------------- 入口 ---------------- */

export function classifyResource(relPath: string, ext: string): ResourceClass {
  const p = relPath.replace(/\\/g, "/");
  const variant = detectVariant(p, ext);

  if (p.startsWith("英文动画/")) return classifyAnimation(p, variant);
  if (p.startsWith("RAZ 全套资源")) return classifyRaz(p, variant);
  if (p.startsWith("牛津树口袋课堂/") || p.startsWith("牛津树/")) return classifyOrt(p, variant);
  if (p.startsWith("Wonders/")) return classifyWonders(p, variant);
  if (p.startsWith("Oxford Phonics World/")) return classifyOpw(p, variant);
  if (p.startsWith("A类— Peekaboo") || p.includes("Peekaboo")) return classifyPeekaboo(p, variant);
  if (p.startsWith("A英语01")) return classifyEnglishBooks(p, variant);

  return { purpose: "其他", series: "other", seriesName: "其他", tier: null, variant, difficulty: null };
}
