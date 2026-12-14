import type { DatabaseSync } from "node:sqlite";
import { randomUUID } from "node:crypto";

/**
 * 定级测评 + 能力画像。
 *
 * 设计依据（来自成熟产品的共同做法）：
 *   1. 先测再给起点，而不是让家长凭感觉填级别
 *   2. 测验形式要适合 6–7 岁：不是选择题，而是「家长陪着读一段，判断读得怎么样」
 *      —— 这就是「五手指法则」的数字化：能顺畅读下来的最高级别就是当前级别
 *   3. 测完给能力画像，之后所有推荐都基于这个画像
 */

export interface PlacementItem {
  level: string;
  title: string;
  words: string[];
  sentences: string[];
}

/** 6 档难度样本，从 RAZ aa 到 E */
export const PLACEMENT_ITEMS: PlacementItem[] = [
  {
    level: "aa",
    title: "单个单词",
    words: ["cat", "dog", "sun", "big", "red"],
    sentences: ["I see a cat."],
  },
  {
    level: "A",
    title: "一页一句",
    words: ["apple", "ball", "jump", "happy"],
    sentences: ["I like apples.", "The ball is red."],
  },
  {
    level: "B",
    title: "两句连读",
    words: ["garden", "friend", "little"],
    sentences: ["My dog likes to play in the garden.", "The cat is little and white."],
  },
  {
    level: "C",
    title: "三句小故事",
    words: ["breakfast", "school", "together"],
    sentences: [
      "Tom gets up early every morning.",
      "He eats breakfast and goes to school with his friend.",
    ],
  },
  {
    level: "D",
    title: "有情节的段落",
    words: ["yesterday", "borrow", "careful"],
    sentences: [
      "Yesterday Lily found a small bird under the tree.",
      "The bird could not fly, so Lily took it home carefully.",
    ],
  },
  {
    level: "E",
    title: "带细节的段落",
    words: ["decided", "surprised", "remember"],
    sentences: [
      "When Ben woke up, it was raining and his bike was wet.",
      "He decided to walk to school, but on the way he saw something surprising.",
    ],
  },
];

export const LEVEL_ORDER = ["aa", "A", "B", "C", "D", "E", "F", "G"];

/** 家长对每一档的判断：3 顺畅 / 2 磕绊 / 1 读不下来 */
export interface PlacementAnswer {
  level: string;
  score: 1 | 2 | 3;
}

export interface PlacementProfile {
  sightWords?: "none" | "few" | "some" | "many";
  phonics?: "none" | "letters" | "cvc" | "more";
}

export interface PlacementResult {
  recommendedLevel: string;
  highestReadable: string;
  answers: PlacementAnswer[];
  profile: PlacementProfile;
  /** 建议的每日任务侧重 */
  focus: string[];
}

/**
 * 计算推荐级别：取「能读（2 或 3）」的最高档；都读不下来就给 aa。
 * 如果某档顺畅但下一档磕绊，说明当前正好在这一档。
 */
export function scorePlacement(answers: PlacementAnswer[], profile: PlacementProfile = {}): PlacementResult {
  const order = LEVEL_ORDER;
  let highestReadable = "aa";

  for (const a of answers) {
    if (a.score >= 2 && order.indexOf(a.level) > order.indexOf(highestReadable)) {
      highestReadable = a.level;
    }
  }

  // 顺畅读下来的最高档
  const smooth = answers.filter((a) => a.score === 3).map((a) => a.level);
  const highestSmooth = smooth.length
    ? smooth.reduce((a, b) => (order.indexOf(a) > order.indexOf(b) ? a : b))
    : null;

  const recommendedLevel = highestSmooth ?? highestReadable;

  const focus: string[] = [];
  if (!profile.sightWords || profile.sightWords === "none" || profile.sightWords === "few") {
    focus.push("高频词：每天 5–10 个，先认读不拼写");
  }
  if (!profile.phonics || profile.phonics === "none" || profile.phonics === "letters") {
    focus.push("拼读：从 26 个字母音开始，每天 5 分钟");
  }
  if (profile.sightWords === "many" && (profile.phonics === "cvc" || profile.phonics === "more")) {
    focus.push("可以开始大量阅读 + 跟读录音");
  }
  if (!focus.length) focus.push("保持每天阅读 + 跟读录音");

  return { recommendedLevel, highestReadable, answers, profile, focus };
}

/* ---------------- 测评记录 ---------------- */

export interface AssessmentRow {
  id: string;
  child_id: string;
  level: string;
  detail: string;
  created_at: string;
}

export function saveAssessment(
  db: DatabaseSync,
  childId: string,
  result: PlacementResult
): AssessmentRow {
  const id = randomUUID();
  db.prepare(
    "INSERT INTO assessments (id, child_id, level, detail) VALUES (?, ?, ?, ?)"
  ).run(id, childId, result.recommendedLevel, JSON.stringify(result));
  return db.prepare("SELECT * FROM assessments WHERE id = ?").get(id) as unknown as AssessmentRow;
}

export function latestAssessment(db: DatabaseSync, childId: string): AssessmentRow | null {
  const row = db
    .prepare("SELECT * FROM assessments WHERE child_id = ? ORDER BY created_at DESC LIMIT 1")
    .get(childId) as AssessmentRow | undefined;
  return row ?? null;
}

/* ---------------- 能力画像（五维） ---------------- */

export interface AbilityPayload {
  /** 每项 0–100 */
  scores: { listen: number; speak: number; read: number; word: number; phonics: number };
  detail: {
    listen: { days: number; minutes: number };
    speak: { recordings: number };
    read: { books: number; mastered: number; minutes: number };
    word: { known: number; total: number };
    phonics: { stagesDone: number; stages: number; wordsKnown: number; words: number };
  };
  weakest: string;
  strongest: string;
}

const ABILITY_LABEL: Record<string, string> = {
  listen: "听力",
  speak: "口语",
  read: "阅读",
  word: "词汇",
  phonics: "拼读",
};

export function buildAbility(db: DatabaseSync, childId: string): AbilityPayload {
  const n = (sql: string, ...args: Array<string | number>): number =>
    Number((db.prepare(sql).get(...args) as { n: number }).n);

  const listenDays = n(
    `SELECT COUNT(DISTINCT date) AS n FROM day_tasks WHERE child_id = ? AND task = 'listen' AND done = 1`,
    childId
  );
  const listenMinutes = n(
    `SELECT COALESCE(SUM(minutes),0) AS n FROM sessions WHERE child_id = ? AND kind = 'listen'`,
    childId
  );
  const recordings = n("SELECT COUNT(*) AS n FROM recordings WHERE child_id = ?", childId);
  // 「读过」= progress.finished，不是 books 表的总行数
  // （books 表是整架书 2618 本，以前拿它当读过的数量 → 阅读分永远 100）
  const booksRead = n("SELECT COUNT(*) AS n FROM progress WHERE child_id = ? AND finished = 1", childId);
  // 「已掌握」和书架同一个口径：手动标记 或 读满 3 遍
  const mastered = n(
    `SELECT COUNT(*) AS n FROM books b
      WHERE b.child_id = ?
        AND (b.mastered = 1 OR COALESCE((SELECT p.play_count FROM progress p WHERE p.child_id = b.child_id AND p.item_id = b.item_id), 0) >= 3)`,
    childId
  );
  const readMinutes = n(
    `SELECT COALESCE(SUM(minutes),0) AS n FROM sessions WHERE child_id = ? AND kind = 'read'`,
    childId
  );
  const sightKnown = n(
    "SELECT COUNT(*) AS n FROM sight_progress WHERE child_id = ? AND known = 1",
    childId
  );
  const phonicsStages = n(
    "SELECT COUNT(*) AS n FROM phonics_progress WHERE child_id = ? AND done = 1",
    childId
  );
  const phonicsWords = n(
    "SELECT COUNT(*) AS n FROM phonics_words WHERE child_id = ? AND known = 1",
    childId
  );

  const clamp = (v: number) => Math.max(0, Math.min(100, Math.round(v)));

  const scores = {
    listen: clamp((listenDays / 20) * 60 + (listenMinutes / 300) * 40),
    speak: clamp((recordings / 30) * 100),
    read: clamp((booksRead / 20) * 50 + (mastered / 10) * 30 + (readMinutes / 600) * 20),
    word: clamp((sightKnown / 92) * 100),
    phonics: clamp((phonicsStages / 7) * 70 + (phonicsWords / 200) * 30),
  };

  const entries = Object.entries(scores) as Array<[string, number]>;
  const weakest = entries.reduce((a, b) => (b[1] < a[1] ? b : a))[0];
  const strongest = entries.reduce((a, b) => (b[1] > a[1] ? b : a))[0];

  return {
    scores,
    detail: {
      listen: { days: listenDays, minutes: listenMinutes },
      speak: { recordings },
      read: { books: booksRead, mastered, minutes: readMinutes },
      word: { known: sightKnown, total: 92 },
      phonics: {
        stagesDone: phonicsStages,
        stages: 7,
        wordsKnown: phonicsWords,
        words: 364,
      },
    },
    weakest,
    strongest,
  };
}

export function abilityLabel(key: string): string {
  return ABILITY_LABEL[key] ?? key;
}

/* ---------------- 级别路径（晋级进度） ---------------- */

export interface LevelPath {
  current: string;
  target: string;
  /** 本级别目标本数 */
  need: number;
  /** 本级别已掌握本数 */
  done: number;
  /** 距离升级还差几本 */
  remaining: number;
  progress: number; // 0-100
}

/** 每级解锁下一级所需掌握本数（6-7 岁，别太苛刻） */
export const MASTER_BOOKS_PER_LEVEL = 10;

export function buildLevelPath(
  db: DatabaseSync,
  childId: string,
  currentLevel: string | null,
  targetLevel: string | null
): LevelPath {
  const lv = currentLevel || "B";
  const done = Number(
    (db
      .prepare("SELECT COUNT(*) AS n FROM books WHERE child_id = ? AND level LIKE ? AND mastered = 1")
      .get(childId, "%" + lv + "%") as { n: number }).n
  );

  const idx = LEVEL_ORDER.indexOf(lv);
  const next = idx >= 0 && idx < LEVEL_ORDER.length - 1 ? LEVEL_ORDER[idx + 1] : targetLevel || lv;

  return {
    current: lv,
    target: next,
    need: MASTER_BOOKS_PER_LEVEL,
    done,
    remaining: Math.max(0, MASTER_BOOKS_PER_LEVEL - done),
    progress: Math.min(100, Math.round((done / MASTER_BOOKS_PER_LEVEL) * 100)),
  };
}
