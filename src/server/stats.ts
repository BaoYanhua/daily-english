import type { DatabaseSync } from "node:sqlite";
import { dateKey, shiftDate, starsForDate, streak } from "../shared/compute.ts";

export interface DayStat {
  date: string;
  done: number;
  stars: number;
  minutes: number;
}

export interface WeekStats {
  days: DayStat[];
  totals: {
    doneTasks: number;
    stars: number;
    minutes: number;
    activeDays: number;
    byKind: { read: number; listen: number; watch: number };
  };
  streak: number;
  bestDay: DayStat | null;
}

/** 最近 N 天（含今天）的学习统计 */
export function buildWeek(db: DatabaseSync, childId: string, days = 7): WeekStats {
  const n = Math.min(Math.max(days, 1), 90);
  const today = dateKey();
  const start = shiftDate(today, -(n - 1));

  const taskRows = db
    .prepare(
      `SELECT date, COUNT(*) AS c FROM day_tasks
        WHERE child_id = ? AND done = 1 AND date >= ? GROUP BY date`
    )
    .all(childId, start) as Array<{ date: string; c: number }>;

  const minuteRows = db
    .prepare(
      `SELECT substr(started_at, 1, 10) AS d, kind, SUM(minutes) AS m
         FROM sessions WHERE child_id = ? AND started_at >= ?
        GROUP BY d, kind`
    )
    .all(childId, start) as Array<{ d: string; kind: string; m: number }>;

  const doneByDate = new Map(taskRows.map((r) => [r.date, Number(r.c)]));
  const minutesByDate = new Map<string, number>();
  const byKind = { read: 0, listen: 0, watch: 0 };

  for (const r of minuteRows) {
    minutesByDate.set(r.d, (minutesByDate.get(r.d) ?? 0) + Number(r.m));
    if (r.kind === "read" || r.kind === "listen" || r.kind === "watch") {
      byKind[r.kind] += Number(r.m);
    }
  }

  const list: DayStat[] = [];
  for (let i = 0; i < n; i++) {
    const d = shiftDate(start, i);
    list.push({
      date: d,
      done: doneByDate.get(d) ?? 0,
      stars: starsForDate(db, childId, d),
      minutes: minutesByDate.get(d) ?? 0,
    });
  }

  const totals = {
    doneTasks: list.reduce((s, x) => s + x.done, 0),
    stars: list.reduce((s, x) => s + x.stars, 0),
    minutes: list.reduce((s, x) => s + x.minutes, 0),
    activeDays: list.filter((x) => x.done > 0).length,
    byKind,
  };

  const bestDay = list.reduce<DayStat | null>(
    (best, x) => (x.stars > 0 && (!best || x.stars > best.stars) ? x : best),
    null
  );

  return { days: list, totals, streak: streak(db, childId, today), bestDay };
}
