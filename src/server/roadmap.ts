/**
 * 学习路线（服务端）：按孩子当前 RAZ 级别，把「主线 + 平行分级 + 动画 + 拼读」拼出来，
 * 所有数量/已看进度都从库里现算。
 */

import type { DatabaseSync } from "node:sqlite";
import {
  ROADMAP_RES,
  RAZ_LEVELS,
  RAZ_LEXILE,
  normalizeRazLevel,
  razIndexOf,
  type RoadmapCard,
  type RoadmapPayload,
  type RoadmapRes,
} from "../shared/roadmap.ts";

function num(db: DatabaseSync, sql: string, ...params: Array<string | number>): number {
  const r = db.prepare(sql).get(...params) as { n: number } | undefined;
  return Number(r?.n ?? 0);
}

interface Counted {
  count: number;
  unit: string;
  note: string | null;
  done: number;
}

function countRes(db: DatabaseSync, childId: string, res: RoadmapRes): Counted {
  const c = res.count;

  if (c.type === "series") {
    const dv = c.difficulty ? " AND r.difficulty = ?" : "";
    const args = c.difficulty ? [c.series, c.difficulty] : [c.series];
    // 各版本集数（去重）→ 默认版本与动画菜单一致：英文字幕 → 中英双语 → 无字幕 → 其它 → 中文
    const vrows = db
      .prepare(
        `SELECT r.variant AS variant, COUNT(DISTINCT lower(r.name)) AS n FROM resources r
          WHERE r.series = ?${dv} AND r.kind = 'video'
          GROUP BY r.variant`
      )
      .all(...args) as Array<{ variant: string; n: number }>;
    const byVariant = new Map(vrows.map((v) => [v.variant, v.n]));
    const pick =
      ["en-sub", "bilingual", "no-sub", "other", "zh"].find((v) => (byVariant.get(v) ?? 0) > 0) ?? null;
    if (!pick) return { count: 0, unit: "集", note: null, done: 0 };
    const episodes = byVariant.get(pick) ?? 0;
    const done = num(
      db,
      `SELECT COUNT(DISTINCT lower(r.name)) AS n
         FROM resource_progress p JOIN resources r ON r.id = p.resource_id
        WHERE r.series = ?${dv} AND r.kind = 'video' AND r.variant = ? AND p.child_id = ? AND p.finished = 1`,
      ...args,
      pick,
      childId
    );
    return { count: episodes, unit: "集", note: null, done };
  }

  if (c.type === "ort") {
    const marks = c.levels.map(() => "?").join(",");
    const books = num(db, `SELECT COUNT(*) AS n FROM items WHERE UPPER(level) IN (${marks})`, ...c.levels.map((l) => l.toUpperCase()));
    const done = num(
      db,
      `SELECT COUNT(*) AS n FROM items i JOIN progress p ON p.item_id = i.id
        WHERE UPPER(i.level) IN (${marks}) AND p.child_id = ? AND p.finished = 1`,
      ...c.levels.map((l) => l.toUpperCase()),
      childId
    );
    const videos = num(
      db,
      `SELECT COUNT(*) AS n FROM resources WHERE series = 'ort' AND kind = 'video' AND difficulty IN (${marks})`,
      ...c.levels
    );
    return { count: books, unit: "本", note: videos ? "配套视频 " + videos + " 集" : null, done };
  }

  // opw
  const marks = c.levels.map(() => "?").join(",");
  const videos = num(
    db,
    `SELECT COUNT(*) AS n FROM resources WHERE series = 'opw' AND kind = 'video' AND difficulty IN (${marks})`,
    ...c.levels
  );
  const audio = num(
    db,
    `SELECT COUNT(*) AS n FROM resources WHERE series = 'opw' AND kind = 'audio' AND difficulty IN (${marks})`,
    ...c.levels
  );
  return { count: videos, unit: "集", note: audio ? "音频 " + audio + " 个" : null, done: 0 };
}

export function buildRoadmap(db: DatabaseSync, childId: string, levelInput: string | null | undefined): RoadmapPayload | null {
  const level = normalizeRazLevel(levelInput);
  if (!level) return null;
  const index = razIndexOf(level);

  // 主线：这个级别的 RAZ 书
  const itemLevel = "RAZ " + (level === "aa" ? "AA" : level);
  const total = num(db, "SELECT COUNT(*) AS n FROM items WHERE UPPER(level) = UPPER(?)", itemLevel);
  const finished = num(
    db,
    `SELECT COUNT(*) AS n FROM items i JOIN progress p ON p.item_id = i.id
      WHERE UPPER(i.level) = UPPER(?) AND p.child_id = ? AND p.finished = 1`,
    itemLevel,
    childId
  );
  const audio = num(
    db,
    `SELECT COUNT(*) AS n FROM items i
      WHERE UPPER(i.level) = UPPER(?)
        AND EXISTS (SELECT 1 FROM assets a WHERE a.item_id = i.id AND a.mime LIKE 'audio/%')`,
    itemLevel
  );

  const cards: RoadmapCard[] = [];
  for (const res of ROADMAP_RES) {
    const from = razIndexOf(res.from);
    const to = razIndexOf(res.to);
    if (from < 0 || to < 0) continue;
    if (index < from || index > to) continue;
    const c = countRes(db, childId, res);
    if (c.count <= 0) continue;
    cards.push({
      id: res.id,
      kind: res.kind,
      name: res.name,
      why: res.why,
      from: res.from,
      to: res.to,
      optional: !!res.optional,
      count: c.count,
      unit: c.unit,
      note: c.note,
      done: c.done,
      link: res.link,
    });
  }

  const kindOrder: Record<string, number> = { graded: 0, video: 1, song: 2, phonics: 3 };
  cards.sort((a, b) => {
    const k = (kindOrder[a.kind] ?? 9) - (kindOrder[b.kind] ?? 9);
    if (k !== 0) return k;
    const pa = ROADMAP_RES.find((r) => r.id === a.id)?.priority ?? 50;
    const pb = ROADMAP_RES.find((r) => r.id === b.id)?.priority ?? 50;
    return pa - pb || a.name.localeCompare(b.name);
  });

  return {
    level,
    label: "RAZ " + level.toUpperCase(),
    lexile: RAZ_LEXILE[level] ?? "",
    index,
    prev: index > 0 ? "RAZ " + RAZ_LEVELS[index - 1].toUpperCase() : null,
    next: index < RAZ_LEVELS.length - 1 ? "RAZ " + RAZ_LEVELS[index + 1].toUpperCase() : null,
    main: {
      level: itemLevel,
      total,
      finished,
      audio,
      readNow: Math.max(0, total - finished),
    },
    cards,
    upgrade: { readThisLevel: finished, suggestAt: 10, ready: finished >= 10 },
  };
}
