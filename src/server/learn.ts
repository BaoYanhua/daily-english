import type { DatabaseSync } from "node:sqlite";
import { DATA } from "../shared/data.ts";

/* ---------------- 经典书单（平行书单） ---------------- */

export interface CatalogRow {
  id: string;
  lv: string;
  cn: string;
  en: string;
  type: string;
  note: string;
  boughtAt: string | null;
  ebookUrl: string | null;
}

function levelOrder(lv: string): string {
  return lv.split("-")[0].toUpperCase();
}

export function buildCatalog(db: DatabaseSync): { rows: CatalogRow[]; groups: Array<{ lv: string; n: number; bought: number }> } {
  const marks = db.prepare("SELECT catalog_id, bought_at, ebook_url FROM catalog_marks").all() as Array<{
    catalog_id: string;
    bought_at: string | null;
    ebook_url: string | null;
  }>;
  const markMap = new Map(marks.map((m) => [m.catalog_id, m]));

  const rows: CatalogRow[] = DATA.parallel.map((p) => {
    const m = markMap.get(p.id);
    return {
      id: p.id,
      lv: p.lv,
      cn: p.cn,
      en: p.en,
      type: p.type,
      note: p.note ?? "",
      boughtAt: m?.bought_at ?? null,
      ebookUrl: m?.ebook_url ?? null,
    };
  });

  const groups = new Map<string, { lv: string; n: number; bought: number }>();
  for (const r of rows) {
    const g = groups.get(r.lv) ?? { lv: r.lv, n: 0, bought: 0 };
    g.n++;
    if (r.boughtAt) g.bought++;
    groups.set(r.lv, g);
  }

  const sortedGroups = [...groups.values()].sort((a, b) =>
    levelOrder(a.lv).localeCompare(levelOrder(b.lv), undefined, { numeric: true })
  );

  return { rows, groups: sortedGroups };
}

export function markCatalog(
  db: DatabaseSync,
  id: string,
  input: { bought?: boolean; ebookUrl?: string | null }
): void {
  const exists = DATA.parallel.some((p) => p.id === id);
  if (!exists) throw new Error("CATALOG_NOT_FOUND");

  const cur = db
    .prepare("SELECT bought_at, ebook_url FROM catalog_marks WHERE catalog_id = ?")
    .get(id) as { bought_at: string | null; ebook_url: string | null } | undefined;

  const bought = input.bought === undefined ? !!cur?.bought_at : input.bought;
  const url = input.ebookUrl === undefined ? (cur?.ebook_url ?? null) : input.ebookUrl;

  db.prepare(
    `INSERT INTO catalog_marks (catalog_id, bought_at, ebook_url) VALUES (?, ?, ?)
     ON CONFLICT(catalog_id) DO UPDATE SET
       bought_at = excluded.bought_at,
       ebook_url = excluded.ebook_url`
  ).run(id, bought ? (cur?.bought_at ?? new Date().toISOString().slice(0, 10)) : null, url);
}

/* ---------------- 拼读闯关 ---------------- */

export interface PhonicsStage {
  id: string;
  name: string;
  en: string;
  raz: string;
  goal: string;
  tip: string;
  groups: Array<{ name: string; words: string[] }>;
  done: boolean;
  knownWords: string[];
}

export function buildPhonics(db: DatabaseSync, childId: string): {
  stages: PhonicsStage[];
  stats: { total: number; done: number; words: number; knownWords: number };
} {
  const prog = db
    .prepare("SELECT stage_id, done FROM phonics_progress WHERE child_id = ?")
    .all(childId) as Array<{ stage_id: string; done: number }>;
  const doneMap = new Map(prog.map((p) => [p.stage_id, !!p.done]));

  const words = db
    .prepare("SELECT word FROM phonics_words WHERE child_id = ? AND known = 1")
    .all(childId) as Array<{ word: string }>;
  const known = new Set(words.map((w) => w.word));

  const stages: PhonicsStage[] = DATA.phonics.map((s) => ({
    id: s.id,
    name: s.name,
    en: s.en,
    raz: s.raz,
    goal: s.goal,
    tip: s.tip,
    groups: s.groups,
    done: doneMap.get(s.id) ?? false,
    knownWords: s.groups.flatMap((g) => g.words).filter((w) => known.has(w)),
  }));

  const allWords = DATA.phonics.flatMap((s) => s.groups.flatMap((g) => g.words));
  return {
    stages,
    stats: {
      total: stages.length,
      done: stages.filter((s) => s.done).length,
      words: allWords.length,
      knownWords: allWords.filter((w) => known.has(w)).length,
    },
  };
}

export function toggleStage(db: DatabaseSync, childId: string, stageId: string, done: boolean): void {
  if (!DATA.phonics.some((s) => s.id === stageId)) throw new Error("STAGE_NOT_FOUND");
  db.prepare(
    `INSERT INTO phonics_progress (child_id, stage_id, done, updated_at) VALUES (?, ?, ?, datetime('now','localtime'))
     ON CONFLICT(child_id, stage_id) DO UPDATE SET done = excluded.done, updated_at = excluded.updated_at`
  ).run(childId, stageId, done ? 1 : 0);
}

export function setPhonicsWord(db: DatabaseSync, childId: string, word: string, known: boolean): void {
  const w = String(word).slice(0, 60);
  if (!w) throw new Error("EMPTY_WORD");
  if (known) {
    db.prepare(
      "INSERT OR REPLACE INTO phonics_words (child_id, word, known) VALUES (?, ?, 1)"
    ).run(childId, w);
  } else {
    db.prepare("DELETE FROM phonics_words WHERE child_id = ? AND word = ?").run(childId, w);
  }
}

/* ---------------- 高频词 ---------------- */

export function buildSight(db: DatabaseSync, childId: string): {
  groups: Array<{ name: string; words: Array<{ w: string; known: boolean }> }>;
  stats: { total: number; known: number };
} {
  const rows = db
    .prepare("SELECT word FROM sight_progress WHERE child_id = ? AND known = 1")
    .all(childId) as Array<{ word: string }>;
  const known = new Set(rows.map((r) => r.word));

  const groups = [
    { name: DATA.sight.prePrimer.name, words: DATA.sight.prePrimer.words },
    { name: DATA.sight.primer.name, words: DATA.sight.primer.words },
  ].map((g) => ({
    name: g.name,
    words: g.words.map((w) => ({ w, known: known.has(w) })),
  }));

  const all = groups.flatMap((g) => g.words);
  return { groups, stats: { total: all.length, known: all.filter((w) => w.known).length } };
}

export function setSightWord(db: DatabaseSync, childId: string, word: string, known: boolean): void {
  const w = String(word).slice(0, 40);
  if (!w) throw new Error("EMPTY_WORD");
  if (known) {
    db.prepare("INSERT OR REPLACE INTO sight_progress (child_id, word, known) VALUES (?, ?, 1)").run(
      childId,
      w
    );
  } else {
    db.prepare("DELETE FROM sight_progress WHERE child_id = ? AND word = ?").run(childId, w);
  }
}

/* ---------------- 孩子设置 ---------------- */

export interface ChildUpdate {
  name?: string;
  avatar?: string;
  level?: string;
  targetLevel?: string;
}

export function updateChild(db: DatabaseSync, childId: string, input: ChildUpdate): void {
  const cur = db.prepare("SELECT * FROM children WHERE id = ?").get(childId) as
    | { name: string; avatar: string | null; level: string | null; target_level: string | null }
    | undefined;
  if (!cur) throw new Error("CHILD_NOT_FOUND");

  db.prepare("UPDATE children SET name = ?, avatar = ?, level = ?, target_level = ? WHERE id = ?").run(
    (input.name ?? cur.name).slice(0, 30),
    (input.avatar ?? cur.avatar ?? "🐰").slice(0, 8),
    (input.level ?? cur.level ?? "B").slice(0, 8),
    (input.targetLevel ?? cur.target_level ?? "G").slice(0, 8),
    childId
  );
}

/* ---------------- 拼读：自动完成判定 ---------------- */

/** 一个阶段认识满多少个词就算这一关过了（每天细水长流，不要求学完整个词表） */
export const PHONICS_STAGE_NEED = 8;

/** 这个拼读词属于哪个阶段 */
export function phonicsStageOfWord(word: string): string | null {
  for (const s of DATA.phonics) {
    for (const g of s.groups) if (g.words.includes(word)) return s.id;
  }
  return null;
}

/** 某阶段已经认识了多少词 */
export function countPhonicsKnown(db: DatabaseSync, childId: string, stageId: string): number {
  const s = DATA.phonics.find((x) => x.id === stageId);
  if (!s) return 0;
  const all = s.groups.flatMap((g) => g.words);
  const rows = db
    .prepare("SELECT word FROM phonics_words WHERE child_id = ? AND known = 1")
    .all(childId) as Array<{ word: string }>;
  const set = new Set(rows.map((r) => r.word));
  return all.filter((w) => set.has(w)).length;
}