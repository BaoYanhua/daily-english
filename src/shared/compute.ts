import type { DatabaseSync } from "node:sqlite";
import { TASK_DEFS, ACTIVE_TASK_IDS, isActiveTask, READ_STEPS } from "./tasks.ts";
import type { TaskId } from "./types.ts";
import { bandOf, levelDistance } from "./levels.ts";
import type { Band } from "./levels.ts";

/* ---------------- 日期（统一本地时区） ---------------- */

/**
 * 本地日期键 YYYY-MM-DD。
 * 所有写库时间都用 datetime('now','localtime')，与这里保持同一时区，
 * 否则 UTC 与本地日混用会在 00:00–08:00 区间错一天。
 */
export function dateKey(d = new Date()): string {
  const p = (n: number) => (n < 10 ? "0" + n : String(n));
  return d.getFullYear() + "-" + p(d.getMonth() + 1) + "-" + p(d.getDate());
}

export function nowLocal(): string {
  const d = new Date();
  const p = (n: number) => (n < 10 ? "0" + n : String(n));
  return (
    d.getFullYear() + "-" + p(d.getMonth() + 1) + "-" + p(d.getDate()) +
    " " + p(d.getHours()) + ":" + p(d.getMinutes()) + ":" + p(d.getSeconds())
  );
}

export function shiftDate(key: string, days: number): string {
  const [y, m, d] = key.split("-").map(Number);
  return dateKey(new Date(y, m - 1, d + days));
}

/* ---------------- 勾选读写 ---------------- */

interface DayRow {
  task: string;
  done: number;
  item_id: string | null;
  completed_at: string | null;
  stars: number;
}

function readRows(db: DatabaseSync, childId: string, date: string): DayRow[] {
  return db
    .prepare(
      "SELECT task, done, item_id, completed_at, stars FROM day_tasks WHERE child_id = ? AND date = ?"
    )
    .all(childId, date) as unknown as DayRow[];
}

export function ensureTaskRow(db: DatabaseSync, childId: string, date: string, task: string): void {
  db.prepare(
    "INSERT OR IGNORE INTO day_tasks (child_id, date, task, done) VALUES (?, ?, ?, 0)"
  ).run(childId, date, task);
}

/** 完成 / 撤销。幂等：重复完成不会重复加星。 */
export function setTaskDone(
  db: DatabaseSync,
  childId: string,
  date: string,
  task: string,
  done: boolean
): void {
  ensureTaskRow(db, childId, date, task);

  if (done) {
    db.prepare(
      `UPDATE day_tasks
         SET done = 1,
             completed_at = COALESCE(completed_at, ?),
             stars = CASE WHEN done = 1 THEN stars ELSE 1 END
       WHERE child_id = ? AND date = ? AND task = ?`
    ).run(nowLocal(), childId, date, task);
  } else {
    db.prepare(
      `UPDATE day_tasks SET done = 0, completed_at = NULL, stars = 0
       WHERE child_id = ? AND date = ? AND task = ?`
    ).run(childId, date, task);
  }
}

/** 学习行为发生后自动勾上对应任务（只能加不能减） */
export function autoTick(db: DatabaseSync, childId: string, task: string, date = dateKey()): void {
  if (!isActiveTask(task)) return;
  setTaskDone(db, childId, date, task, true);
}

/* ---------------- 「读一本书」的三个步骤 ---------------- */

/**
 * 记一步完成。
 *
 * 三步：listen（听一遍）/ read（看图读一遍）/ speak（跟读 2 句）。
 * 每记一步就检查一次：三步齐了给「读一本书」打勾 + 星。
 * 这是「任务打勾」的唯一写入路径，保证和 progress 口径一致。
 */
export function markStep(
  db: DatabaseSync,
  childId: string,
  task: string,
  step: string,
  itemId: string | null = null,
  date = dateKey()
): void {
  db.prepare(
    `INSERT INTO task_steps (child_id, date, task, step, item_id, done_at)
     VALUES (?, ?, ?, ?, ?, datetime('now','localtime'))
     ON CONFLICT(child_id, date, task, step) DO UPDATE SET
       done_at = COALESCE(task_steps.done_at, excluded.done_at),
       item_id = COALESCE(task_steps.item_id, excluded.item_id)`
  ).run(childId, date, task, step, itemId);

  if (task === "read") completeReadIfDone(db, childId, date);
}

/** 今天「读一本书」已经完成了哪几步 → step id 集合 */
export function doneSteps(db: DatabaseSync, childId: string, date = dateKey()): Set<string> {
  const rows = db
    .prepare("SELECT step FROM task_steps WHERE child_id = ? AND date = ? AND task = 'read'")
    .all(childId, date) as Array<{ step: string }>;
  return new Set(rows.map((r) => r.step));
}

/** 这本书需要几步才算「读一本书」完成；没有音频的书只要求读一遍 */
function requiredSteps(db: DatabaseSync, itemId: string | null): string[] {
  if (!itemId) return ["read"];
  const hasAudio = db
    .prepare("SELECT 1 AS x FROM assets WHERE item_id = ? AND mime LIKE 'audio/%' LIMIT 1")
    .get(itemId);
  return hasAudio ? READ_STEPS.map((s) => s.id) : ["read"];
}

/** 三步齐了 → 给「读一本书」打勾 */
export function completeReadIfDone(db: DatabaseSync, childId: string, date = dateKey()): boolean {
  const row = db
    .prepare("SELECT item_id, done FROM day_tasks WHERE child_id = ? AND date = ? AND task = 'read'")
    .get(childId, date) as { item_id: string | null; done: number } | undefined;
  if (!row || !row.item_id) return false;

  const have = doneSteps(db, childId, date);
  const need = requiredSteps(db, row.item_id);
  const all = need.every((s) => have.has(s));
  if (all && row.done !== 1) setTaskDone(db, childId, date, "read", true);
  return all;
}

/**
 * 状态对齐（每次读今日任务时跑一遍）。
 *
 * 以前 day_tasks / progress / books.mastered 三套各记各的，
 * 会出现「今日任务打勾了、书架却说没读过」。现在以 progress 为真相做一次对齐：
 *   - 今天读过（progress.finished=1）→ 补上 read 步骤
 *   - 任务已打勾但 progress 没完成 → 补成已读（勾了就算读了）
 *   - 老数据里 listen / speak 的勾选 → 映射成对应步骤
 */
export function reconcileReadState(db: DatabaseSync, childId: string, date = dateKey()): void {
  const row = db
    .prepare("SELECT item_id, done FROM day_tasks WHERE child_id = ? AND date = ? AND task = 'read'")
    .get(childId, date) as { item_id: string | null; done: number } | undefined;

  // 旧的两张任务卡（listen / speak）今天打过的勾，折成「读一本书」的步骤
  const legacy = db
    .prepare(
      "SELECT task, done FROM day_tasks WHERE child_id = ? AND date = ? AND task IN ('listen','speak') AND done = 1"
    )
    .all(childId, date) as Array<{ task: string }>;
  for (const l of legacy) {
    db.prepare(
      `INSERT OR IGNORE INTO task_steps (child_id, date, task, step, item_id, done_at)
       VALUES (?, ?, 'read', ?, ?, datetime('now','localtime'))`
    ).run(childId, date, l.task, row?.item_id ?? null);
  }

  if (!row || !row.item_id) return;
  const itemId = row.item_id;
  const p = db
    .prepare("SELECT finished, updated_at FROM progress WHERE child_id = ? AND item_id = ?")
    .get(childId, itemId) as { finished: number; updated_at: string } | undefined;

  if (row.done === 1 && (!p || p.finished !== 1)) {
    // 任务打了勾但进度没记——以勾为准，补上已读
    db.prepare(
      `INSERT INTO progress (child_id, item_id, position, finished, play_count, updated_at)
       VALUES (?, ?, 1, 1, 1, datetime('now','localtime'))
       ON CONFLICT(child_id, item_id) DO UPDATE SET finished = 1, updated_at = datetime('now','localtime')`
    ).run(childId, itemId);
    // 老口径的「读完」= 三步都做了，补齐，免得进度条看起来只走了一步
    for (const step of READ_STEPS.map((s) => s.id)) {
      db.prepare(
        `INSERT OR IGNORE INTO task_steps (child_id, date, task, step, item_id, done_at)
         VALUES (?, ?, 'read', ?, ?, datetime('now','localtime'))`
      ).run(childId, date, step, itemId);
    }
  } else if (p && p.finished === 1 && String(p.updated_at).slice(0, 10) === date) {
    db.prepare(
      `INSERT OR IGNORE INTO task_steps (child_id, date, task, step, item_id, done_at)
       VALUES (?, ?, 'read', 'read', ?, datetime('now','localtime'))`
    ).run(childId, date, itemId);
  }

  completeReadIfDone(db, childId, date);
}

/* ---------------- 星星与连击 ---------------- */

const BONUS_ALL_DONE = 5;

export function starsForDate(db: DatabaseSync, childId: string, date: string): number {
  const rows = readRows(db, childId, date);
  const done = rows.filter((r) => r.done);
  if (done.length === 0) return 0;
  const base = done.reduce((s, r) => s + (r.stars || 1), 0);
  return base + (done.length >= ACTIVE_TASK_IDS.length ? BONUS_ALL_DONE : 0);
}

export function totalStars(db: DatabaseSync, childId: string): number {
  const rows = db
    .prepare(
      `SELECT date, COUNT(*) AS n, SUM(stars) AS s
         FROM day_tasks WHERE child_id = ? AND done = 1 GROUP BY date`
    )
    .all(childId) as Array<{ date: string; n: number; s: number }>;

  let total = 0;
  for (const r of rows) {
    const n = Number(r.n) || 0;
    if (n === 0) continue;
    total += Number(r.s) || n;
    if (n >= ACTIVE_TASK_IDS.length) total += BONUS_ALL_DONE;
  }
  return total;
}

export function hasActivity(db: DatabaseSync, childId: string, date: string): boolean {
  return !!db
    .prepare("SELECT 1 AS x FROM day_tasks WHERE child_id = ? AND date = ? AND done = 1 LIMIT 1")
    .get(childId, date);
}

/** 今天还没开始不算断（从昨天往前数）；昨天也没做才是 0 */
export function streak(db: DatabaseSync, childId: string, ref = dateKey()): number {
  let cur = ref;
  if (!hasActivity(db, childId, cur)) {
    cur = shiftDate(cur, -1);
    if (!hasActivity(db, childId, cur)) return 0;
  }
  let n = 0;
  while (hasActivity(db, childId, cur) && n < 4000) {
    n++;
    cur = shiftDate(cur, -1);
  }
  return n;
}

/* ---------------- 选材 ---------------- */

interface ItemLite {
  id: string;
  title: string;
  kind: string;
  level: string | null;
  seq: number | null;
  assetId: string | null;
  finished: number;
  hasAudio: number;
  hasVideo: number;
}

function loadItems(db: DatabaseSync, childId: string): ItemLite[] {
  return db
    .prepare(
      `SELECT i.id, i.title, i.kind, i.level, i.seq,
         (SELECT a.id FROM assets a WHERE a.item_id = i.id
           ORDER BY CASE a.role WHEN 'pdf' THEN 0 WHEN 'video' THEN 1 ELSE 2 END LIMIT 1) AS assetId,
         COALESCE((SELECT p.finished FROM progress p WHERE p.child_id = ? AND p.item_id = i.id), 0) AS finished,
         EXISTS(SELECT 1 FROM assets a WHERE a.item_id = i.id AND a.role = 'audio') AS hasAudio,
         EXISTS(SELECT 1 FROM assets a WHERE a.item_id = i.id AND a.role = 'video') AS hasVideo
       FROM items i`
    )
    .all(childId) as unknown as ItemLite[];
}

/**
 * 挑一个最合适的条目：
 *   同级别 > 相邻级别 > 其他级别；
 *   同档内：没读过的优先 > 序号小的优先 > 标题排序（保证可复现）
 */
function pickBest(
  items: ItemLite[],
  childBand: Band | null,
  pred: (i: ItemLite) => boolean
): ItemLite | null {
  const pool = items.filter(pred);
  if (!pool.length) return null;

  const scored = pool.map((i) => ({
    i,
    r: levelDistance(childBand, bandOf(i.level)),
  }));

  scored.sort(
    (a, b) =>
      a.r - b.r ||
      a.i.finished - b.i.finished ||
      (a.i.seq ?? 9999) - (b.i.seq ?? 9999) ||
      a.i.title.localeCompare(b.i.title)
  );
  return scored[0].i;
}

/**
 * 给家长解释「为什么推荐这本」。
 * 之前只有书名，家长不知道是复习还是新书、是不是降级了。
 */
function reasonFor(
  task: string,
  item: ItemLite,
  childLevel: string | null,
  childBand: Band | null
): string {
  const band = bandOf(item.level);
  const dist = levelDistance(childBand, band);

  if (item.finished === 1) return "复习：以前读过，今天再过一遍";
  if (dist === 0) return "新书：和你现在的 " + (childLevel ?? "当前") + " 级正好匹配";
  if (dist === 1) return "新书：相邻级别，稍微有点挑战";
  if (task === "video") return "看动画：这套适合当前难度";
  return "新书：从库里挑的";
}

const isBook = (i: ItemLite) => i.hasVideo === 0;
const isVideo = (i: ItemLite) => i.hasVideo === 1;

/* ---------------- 今日任务 ---------------- */

export interface TodayStep {
  id: string;
  name: string;
  icon: string;
  done: boolean;
  doneAt: string | null;
}

export interface TodayTask {
  id: TaskId;
  name: string;
  icon: string;
  minutes: number;
  hint: string;
  done: boolean;
  completedAt: string | null;
  stars: number;
  target: { itemId: string; title: string; assetId: string | null; level: string | null } | null;
  levelFallback: boolean;
  /** 这项任务要去哪个菜单做（拼读、高频词没有具体书目，靠这个导航） */
  link: "phonics" | "sight" | null;
  /** 「读一本书」的三个步骤进度；其它任务为空数组 */
  steps: TodayStep[];
}

export interface TodayPayload {
  date: string;
  tasks: TodayTask[];
  stats: {
    done: number;
    total: number;
    starsToday: number;
    starsTotal: number;
    streak: number;
    allDone: boolean;
  };
}

/**
 * 今日任务台。
 * 选题一旦写入 day_tasks.item_id 就固定，当天不再变动。
 */
export function buildToday(
  db: DatabaseSync,
  childId: string,
  level: string | null,
  date = dateKey()
): TodayPayload {
  // 先把 day_tasks / progress 对齐（读一本书的三步 + 已读状态）
  reconcileReadState(db, childId, date);

  let rows = readRows(db, childId, date);
  const items = loadItems(db, childId);
  const byId = new Map(items.map((i) => [i.id, i]));
  const childBand = bandOf(level);

  const rowOf = (task: string) => rows.find((r) => r.task === task);
  const needsPick = (task: string) => {
    const r = rowOf(task);
    return !r || !r.item_id;
  };

  // 「读一本书」要能听、能读、能跟读 → 优先选有音频的 RAZ 书
  const readPick = needsPick("read")
    ? pickBest(items, childBand, (i) => isBook(i) && i.hasAudio === 1) ??
      pickBest(items, childBand, isBook)
    : null;
  const videoPick = needsPick("video") ? pickBest(items, childBand, isVideo) : null;

  const assignment: Record<string, string | null> = {
    read: readPick?.id ?? null,
    phonics: null, // 拼读没有具体条目，去「拼读闯关」做
    video: videoPick?.id ?? null,
    sight: null, // 高频词没有具体条目，去「高频词」做
  };

  db.exec("BEGIN");
  try {
    for (const [task, itemId] of Object.entries(assignment)) {
      if (!needsPick(task)) continue;
      db.prepare(
        `INSERT INTO day_tasks (child_id, date, task, done, item_id) VALUES (?, ?, ?, 0, ?)
         ON CONFLICT(child_id, date, task) DO UPDATE
           SET item_id = COALESCE(day_tasks.item_id, excluded.item_id)`
      ).run(childId, date, task, itemId);
    }
    db.exec("COMMIT");
  } catch (e) {
    db.exec("ROLLBACK");
    throw e;
  }

  rows = readRows(db, childId, date);
  const rowMap = new Map(rows.map((r) => [r.task, r]));

  const stepsDone = doneSteps(db, childId, date);

  const tasks: TodayTask[] = TASK_DEFS.map((t) => {
    const r = rowMap.get(t.id);
    const it = r?.item_id ? byId.get(r.item_id) ?? null : null;
    const steps: TodayStep[] =
      t.id === "read" && it
        ? READ_STEPS.map((s) => ({
            id: s.id,
            name: s.name,
            icon: s.icon,
            done: stepsDone.has(s.id),
            doneAt: null,
          }))
        : [];
    const stepDone = steps.length > 0 && steps.every((s) => s.done);
    const done = steps.length > 0 ? stepDone : !!r?.done;
    return {
      id: t.id,
      name: t.name,
      icon: t.icon,
      minutes: t.minutes,
      hint: t.hint,
      done,
      completedAt: r?.completed_at ?? null,
      stars: r?.stars ?? 0,
      target: it ? { itemId: it.id, title: it.title, assetId: it.assetId, level: it.level } : null,
      link: t.id === "phonics" ? "phonics" : t.id === "sight" ? "sight" : null,
      steps,
      levelFallback: !!(it && level && it.level && bandOf(it.level) && childBand
        ? levelDistance(childBand, bandOf(it.level)) > 0
        : false),
    };
  });

  const doneCount = tasks.filter((t) => t.done).length;

  return {
    date,
    tasks,
    stats: {
      done: doneCount,
      total: tasks.length,
      starsToday: starsForDate(db, childId, date),
      starsTotal: totalStars(db, childId),
      streak: streak(db, childId, date),
      allDone: doneCount === tasks.length,
    },
  };
}
