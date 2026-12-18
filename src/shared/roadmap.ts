/**
 * 「学习路线」数据（2026-12-18，接入 NAS 新资源后）。
 *
 * 思路：给孩子当前 RAZ 级别，返回「今天可以怎么搭」——
 *   主线 RAZ + 平行分级（牛津树）+ 动画（按 littlefox / 小猪佩奇 等）+ 拼读（OPW）+ 儿歌。
 *
 * 每套资源标一个「等效 RAZ 区间」（from → to），按区间取，不手写 29 张表。
 * 对照依据：
 *   - 蓝思/ATOS：Learning A-Z Correlation Chart + littlefox 官方 Correlation Chart
 *   - littlefox：L1 AR 0.1–1.5 / L2 1.5–2.0 / L3 2.0–2.5 / L4 2.5–3.0 / L5 3.0–4.0 /
 *                L6 3.5–4.5 / L7 4.0–5.5 / L8 4.5–6.5 / L9 5.0–7.0
 *     按 Lexile 与 RAZ 对照（aa–A BR70–10L；B–C BR40–160L；D–E 160–310L；
 *     F–G 300–450L；H–J 430–530L；K–L 510–620L；M–N 530–810L；O–P 600–850L；
 *     Q–R 660–930L；S–T 790–940L；U–W 820–1030L；X–Z 890–1080L）取重叠区间
 *   - 蓝色小考拉「难度在 Level C 左右」；动物王国大冒险「对标 RAZ K–M」
 *   - 其他动画按常见书单/难度粗略估算，仅作横向选片参考
 *   - OPW 从 RAZ C–D（约 300 词）开始（知乎上完 OPW 5 的家长建议）
 */

/** RAZ 29 级顺序（和 levels.ts 的 RAZ_ORDER 一致） */
export const RAZ_LEVELS = [
  "aa", "A", "B", "C", "D", "E", "F", "G", "H", "I", "J", "K", "L", "M",
  "N", "O", "P", "Q", "R", "S", "T", "U", "V", "W", "X", "Y", "Z", "Z1", "Z2",
];

/** 蓝思值（参考 Learning A-Z 官方对照表的公开整理版） */
export const RAZ_LEXILE: Record<string, string> = {
  aa: "BR70L–10L", A: "BR70L–10L", B: "BR40L–160L", C: "BR40L–160L",
  D: "160L–310L", E: "160L–310L", F: "300L–450L", G: "300L–450L",
  H: "430L–530L", I: "430L–530L", J: "430L–530L", K: "510L–620L", L: "510L–620L",
  M: "530L–810L", N: "530L–810L", O: "600L–850L", P: "600L–850L",
  Q: "660L–930L", R: "660L–930L", S: "790L–940L", T: "790L–940L",
  U: "820L–1030L", V: "820L–1030L", W: "820L–1030L",
  X: "890L–1080L", Y: "890L–1080L", Z: "890L–1080L", Z1: "920L–1120L", Z2: "920L–1120L",
};

/** 把 "RAZ b" / "B" / "raz AA" 归一成 RAZ 级别（保留大小写：aa 小写，其余大写） */
export function normalizeRazLevel(input: string | null | undefined): string | null {
  if (!input) return null;
  const t = String(input).trim().replace(/^raz\s*/i, "");
  if (!t) return null;
  const hit = RAZ_LEVELS.find((l) => l.toLowerCase() === t.toLowerCase());
  return hit ?? null;
}

export function razIndexOf(level: string): number {
  return RAZ_LEVELS.findIndex((l) => l === level);
}

export type RoadmapKind = "graded" | "video" | "song" | "phonics";

export interface RoadmapLink {
  tab: "cartoon" | "shelf" | "phonics";
  sub?: string;
}

export type RoadmapCount =
  | { type: "series"; series: string; difficulty?: string }
  | { type: "ort"; levels: string[] }
  | { type: "opw"; levels: string[] };

export interface RoadmapRes {
  id: string;
  kind: RoadmapKind;
  name: string;
  why: string;
  from: string;
  to: string;
  link: RoadmapLink | null;
  count: RoadmapCount;
  /** 越小越推荐（同 kind 内排序用） */
  priority?: number;
  /** 选填：教材之类没有页面入口的，显示「资料库有」 */
  optional?: boolean;
}

const LITTLEFOX: Array<{ lv: number; from: string; to: string; ar: string; why: string }> = [
  { lv: 1, from: "aa", to: "E", ar: "AR 0.1–1.5", why: "分级动画 L1（ABC Book / Word Families / Bat and Friends…）" },
  { lv: 2, from: "D", to: "G", ar: "AR 1.5–2.0", why: "分级动画 L2（Sam and Lucky / Bird and Kip…）" },
  { lv: 3, from: "F", to: "J", ar: "AR 2.0–2.5", why: "分级动画 L3（Wizard and Cat / Cinderella…）" },
  { lv: 4, from: "H", to: "L", ar: "AR 2.5–3.0", why: "分级动画 L4（Rocket Girl / Danny's Adventures…）" },
  { lv: 5, from: "K", to: "P", ar: "AR 3.0–4.0", why: "分级动画 L5（西游记 108 集 / The Jungle Book…）" },
  { lv: 6, from: "L", to: "Q", ar: "AR 3.5–4.5", why: "分级动画 L6（Monster Academy / Peter Pan…）" },
  { lv: 7, from: "N", to: "S", ar: "AR 4.0–5.5", why: "分级动画 L7（Red Magic / Huckleberry Finn…）" },
  { lv: 8, from: "S", to: "W", ar: "AR 4.5–6.5", why: "分级动画 L8" },
  { lv: 9, from: "T", to: "Z2", ar: "AR 5.0–7.0", why: "分级动画 L9（名著简写：O. Henry / Dracula…）" },
];

export const ROADMAP_RES: RoadmapRes[] = [
  /* ---------------- 平行分级：牛津树 ---------------- */
  { id: "ort-1", kind: "graded", name: "牛津树 ORT 1", why: "同一难度带的另一套分级，故事为主", from: "aa", to: "A", link: { tab: "shelf", sub: "ORT 1" }, count: { type: "ort", levels: ["ORT 1"] }, priority: 1 },
  { id: "ort-12", kind: "graded", name: "牛津树 ORT 1+至2", why: "同级别平行分级：一边 RAZ，一边牛津树", from: "B", to: "C", link: { tab: "shelf", sub: "ORT 1+至2" }, count: { type: "ort", levels: ["ORT 1+至2"] }, priority: 1 },
  { id: "ort-3", kind: "graded", name: "牛津树 ORT 3", why: "句子变长，故事性更强", from: "D", to: "E", link: { tab: "shelf", sub: "ORT 3" }, count: { type: "ort", levels: ["ORT 3"] }, priority: 1 },
  { id: "ort-45", kind: "graded", name: "牛津树 ORT 4–5", why: "从短句到段落，衔接章节", from: "F", to: "G", link: { tab: "shelf", sub: "ORT 4" }, count: { type: "ort", levels: ["ORT 4", "ORT 5"] }, priority: 1 },
  { id: "ort-67", kind: "graded", name: "牛津树 ORT 6–7", why: "有章节感的故事，泛读主线", from: "H", to: "J", link: { tab: "shelf", sub: "ORT 6" }, count: { type: "ort", levels: ["ORT 6", "ORT 7"] }, priority: 1 },
  { id: "ort-89", kind: "graded", name: "牛津树 ORT 8–9", why: "桥梁/初章过渡", from: "K", to: "M", link: { tab: "shelf", sub: "ORT 8" }, count: { type: "ort", levels: ["ORT 8", "ORT 9"] }, priority: 1 },
  { id: "ort-9", kind: "graded", name: "牛津树 ORT 9（泛听）", why: "到这个级别可以当泛听材料回看", from: "N", to: "Z2", link: { tab: "shelf", sub: "ORT 9" }, count: { type: "ort", levels: ["ORT 9"] }, priority: 3 },

  /* ---------------- 动画：01 零基础 ---------------- */
  { id: "wow-english", kind: "video", name: "Wow English", why: "零基础真人 + 动画，句子短、重复多", from: "aa", to: "C", link: { tab: "cartoon", sub: "wow-english" }, count: { type: "series", series: "wow-english" }, priority: 6 },
  { id: "yakka-dee", kind: "video", name: "Yakka Dee", why: "一个词一个词地教，语速慢，零基础友好", from: "aa", to: "C", link: { tab: "cartoon", sub: "yakka-dee" }, count: { type: "series", series: "yakka-dee" }, priority: 7 },
  { id: "big-muzzy", kind: "video", name: "Big Muzzy", why: "经典教学动画，句子复现率高", from: "A", to: "D", link: { tab: "cartoon", sub: "big-muzzy" }, count: { type: "series", series: "big-muzzy" }, priority: 8 },

  /* ---------------- 动画：02 幼小衔接 ---------------- */
  ...LITTLEFOX.map((l) => ({
    id: "littlefox-l" + l.lv,
    kind: "video" as const,
    name: "littlefox L" + l.lv,
    why: l.why + " · " + l.ar,
    from: l.from,
    to: l.to,
    link: { tab: "cartoon" as const, sub: "littlefox:L" + l.lv },
    count: { type: "series" as const, series: "littlefox", difficulty: "L" + l.lv },
    priority: 1,
  })),
  { id: "maisy", kind: "video", name: "小鼠波波 Maisy", why: "画面简单、语速慢，幼小衔接过渡", from: "aa", to: "C", link: { tab: "cartoon", sub: "maisy" }, count: { type: "series", series: "maisy" }, priority: 4 },
  { id: "didi-day", kind: "video", name: "Didi 狗的一天", why: "短句 + 日常场景，零基础可看", from: "aa", to: "B", link: { tab: "cartoon", sub: "didi-day" }, count: { type: "series", series: "didi-day" }, priority: 5 },

  /* ---------------- 动画：03 进阶理解 ---------------- */
  { id: "penelope", kind: "video", name: "蓝色小考拉", why: "语速比小猪佩奇慢；「难度在 Level C 左右」", from: "B", to: "D", link: { tab: "cartoon", sub: "penelope" }, count: { type: "series", series: "penelope" }, priority: 2 },
  { id: "peppa", kind: "video", name: "小猪佩奇", why: "生活场景、句子重复；有英文字幕 / 双语 / 无字幕三版", from: "C", to: "G", link: { tab: "cartoon", sub: "peppa" }, count: { type: "series", series: "peppa" }, priority: 3 },
  { id: "animal-kingdom", kind: "video", name: "动物王国大冒险", why: "对标 RAZ K–M（蓝思 600–800L）", from: "K", to: "M", link: { tab: "cartoon", sub: "animal-kingdom" }, count: { type: "series", series: "animal-kingdom" }, priority: 2 },

  /* ---------------- 动画：04 专业拓展 ---------------- */
  { id: "magic-school-bus", kind: "video", name: "神奇校车", why: "科普动画，能听懂简单科普后上", from: "I", to: "N", link: { tab: "cartoon", sub: "magic-school-bus" }, count: { type: "series", series: "magic-school-bus" }, priority: 5 },
  { id: "mickey", kind: "video", name: "米奇妙妙屋", why: "迪士尼，日常词汇多", from: "D", to: "H", link: { tab: "cartoon", sub: "mickey" }, count: { type: "series", series: "mickey" }, priority: 6 },
  { id: "bluey", kind: "video", name: "布鲁伊", why: "澳洲家庭日常，语速偏快", from: "G", to: "K", link: { tab: "cartoon", sub: "bluey" }, count: { type: "series", series: "bluey" }, priority: 6 },
  { id: "caillou", kind: "video", name: "卡由", why: "生活故事，句子比佩奇长一点", from: "E", to: "J", link: { tab: "cartoon", sub: "caillou" }, count: { type: "series", series: "caillou" }, priority: 7 },
  { id: "dora", kind: "video", name: "爱探险的朵拉", why: "互动式提问，日常词汇", from: "D", to: "H", link: { tab: "cartoon", sub: "dora" }, count: { type: "series", series: "dora" }, priority: 6 },
  { id: "pip-posy", kind: "video", name: "波西和皮普", why: "友情故事，语速适中", from: "C", to: "G", link: { tab: "cartoon", sub: "pip-posy" }, count: { type: "series", series: "pip-posy" }, priority: 5 },
  { id: "fixies", kind: "video", name: "螺丝钉 the Fixies", why: "科普 + 生活，句子偏长", from: "H", to: "L", link: { tab: "cartoon", sub: "fixies" }, count: { type: "series", series: "fixies" }, priority: 8 },
  { id: "hey-duggee", kind: "video", name: "Hey Duggee", why: "幼儿园小故事，重复多", from: "D", to: "H", link: { tab: "cartoon", sub: "hey-duggee" }, count: { type: "series", series: "hey-duggee" }, priority: 7 },
  { id: "journey-west", kind: "video", name: "西游记（英文版）", why: "熟悉的故事 + 英文配音", from: "G", to: "K", link: { tab: "cartoon", sub: "journey-west" }, count: { type: "series", series: "journey-west" }, priority: 8 },

  /* ---------------- 儿歌 · 低幼 ---------------- */
  { id: "cocomelon", kind: "song", name: "Cocomelon 儿歌", why: "磨耳朵背景音，不要求跟读", from: "aa", to: "B", link: { tab: "cartoon", sub: "cocomelon" }, count: { type: "series", series: "cocomelon" }, priority: 1 },
  { id: "vocab-land", kind: "song", name: "词汇妙趣国", why: "2 岁+ 低幼词汇动画", from: "aa", to: "A", link: { tab: "cartoon", sub: "vocab-land" }, count: { type: "series", series: "vocab-land" }, priority: 2 },
  { id: "guli", kind: "song", name: "古力小超人", why: "2–6 岁零基础低幼动画", from: "aa", to: "A", link: { tab: "cartoon", sub: "guli" }, count: { type: "series", series: "guli" }, priority: 3 },

  /* ---------------- 自然拼读 ---------------- */
  { id: "opw-1", kind: "phonics", name: "Oxford Phonics World 1", why: "从字母音开始（RAZ B–C 可以先听着）", from: "B", to: "E", link: { tab: "phonics" }, count: { type: "opw", levels: ["OPW 1"] }, priority: 1 },
  { id: "opw-2", kind: "phonics", name: "Oxford Phonics World 2", why: "短元音", from: "D", to: "F", link: { tab: "phonics" }, count: { type: "opw", levels: ["OPW 2"] }, priority: 2 },
  { id: "opw-3", kind: "phonics", name: "Oxford Phonics World 3", why: "长元音", from: "E", to: "H", link: { tab: "phonics" }, count: { type: "opw", levels: ["OPW 3"] }, priority: 3 },
  { id: "opw-4", kind: "phonics", name: "Oxford Phonics World 4", why: "辅音连缀", from: "G", to: "J", link: { tab: "phonics" }, count: { type: "opw", levels: ["OPW 4"] }, priority: 4 },
  { id: "opw-5", kind: "phonics", name: "Oxford Phonics World 5", why: "字母组合", from: "I", to: "M", link: { tab: "phonics" }, count: { type: "opw", levels: ["OPW 5"] }, priority: 5 },
];

export interface RoadmapCard {
  id: string;
  kind: RoadmapKind;
  name: string;
  why: string;
  from: string;
  to: string;
  optional: boolean;
  count: number;
  unit: string;
  note: string | null;
  done: number;
  link: RoadmapLink | null;
}

export interface RoadmapPayload {
  /** 归一后的 RAZ 级别，如 "B" */
  level: string;
  /** 展示用，如 "RAZ B" */
  label: string;
  lexile: string;
  index: number;
  prev: string | null;
  next: string | null;
  main: {
    level: string;
    total: number;
    finished: number;
    audio: number;
    readNow: number;
  };
  cards: RoadmapCard[];
  upgrade: { readThisLevel: number; suggestAt: number; ready: boolean };
}
