import type { DatabaseSync } from "node:sqlite";
import { buildWeek } from "./stats.ts";
import { buildAbility } from "./placement.ts";
import { dateKey, shiftDate } from "../shared/compute.ts";

/**
 * 周目标 + 家长周报。
 *
 * 参考：
 *   - Scholastic Literacy Pro：让学生自己设「每周读几天、每天多久」，系统自动记录达成
 *   - 奇喵陪伴：家长端不只给数据，还给「看得懂的一句话 + 怎么回应孩子」
 */

export interface Goals {
  weeklyDays: number; // 每周至少几天
  dailyMinutes: number; // 每天多少分钟
}

const DEFAULT_GOALS: Goals = { weeklyDays: 5, dailyMinutes: 15 };

function readSetting(db: DatabaseSync, key: string): string | null {
  const row = db.prepare("SELECT value FROM app_settings WHERE key = ?").get(key) as
    | { value: string }
    | undefined;
  return row?.value ?? null;
}

function writeSetting(db: DatabaseSync, key: string, value: string): void {
  db.prepare(
    "INSERT INTO app_settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value"
  ).run(key, value);
}

export function getGoals(db: DatabaseSync): Goals {
  return {
    weeklyDays: Number(readSetting(db, "goal_weekly_days") ?? DEFAULT_GOALS.weeklyDays),
    dailyMinutes: Number(readSetting(db, "goal_daily_minutes") ?? DEFAULT_GOALS.dailyMinutes),
  };
}

export function setGoals(db: DatabaseSync, goals: Partial<Goals>): Goals {
  const cur = getGoals(db);
  const next: Goals = {
    weeklyDays: Math.max(1, Math.min(7, Number(goals.weeklyDays ?? cur.weeklyDays) || cur.weeklyDays)),
    dailyMinutes: Math.max(
      5,
      Math.min(120, Number(goals.dailyMinutes ?? cur.dailyMinutes) || cur.dailyMinutes)
    ),
  };
  writeSetting(db, "goal_weekly_days", String(next.weeklyDays));
  writeSetting(db, "goal_daily_minutes", String(next.dailyMinutes));
  return next;
}

export interface WeeklyReport {
  goals: Goals;
  /** 本周（最近 7 天）达成情况 */
  progress: {
    activeDays: number;
    dayRatio: number; // 0-100
    totalMinutes: number;
    minuteRatio: number;
    metDays: number; // 达到每日分钟目标的天数
  };
  /** 最近 7 天看/听的媒体数量（原始文件，不进 sessions） */
  media: { videos: number; audios: number };
  /** 一句话总结，家长可以直接读 */
  headline: string;
  /** 具体做了什么 */
  highlights: string[];
  /** 给家长的建议话术 */
  tips: string[];
}

export function buildWeeklyReport(db: DatabaseSync, childId: string, childName: string): WeeklyReport {
  const goals = getGoals(db);
  const week = buildWeek(db, childId, 7);
  const ability = buildAbility(db, childId);

  const activeDays = week.totals.activeDays;
  const dayRatio = Math.min(100, Math.round((activeDays / goals.weeklyDays) * 100));

  const metDays = week.days.filter((d) => d.minutes >= goals.dailyMinutes).length;
  const totalMinutes = week.totals.minutes;
  const minuteRatio = Math.min(100, Math.round((metDays / goals.weeklyDays) * 100));

  // 动画 / 音频的进度单独记在 resource_progress，这里一起统计
  const mediaRows = db
    .prepare(
      `SELECT r.kind AS kind, COUNT(*) AS n
         FROM resource_progress p JOIN resources r ON r.id = p.resource_id
        WHERE p.child_id = ? AND p.finished = 1
          AND p.updated_at >= datetime('now','localtime','-7 days')
        GROUP BY r.kind`
    )
    .all(childId) as Array<{ kind: string; n: number }>;
  const media = {
    videos: Number(mediaRows.find((r) => r.kind === "video")?.n ?? 0),
    audios: Number(mediaRows.find((r) => r.kind === "audio")?.n ?? 0),
  };

  const highlights: string[] = [];
  if (week.totals.doneTasks > 0) highlights.push("完成 " + week.totals.doneTasks + " 项任务");
  if (media.videos > 0) highlights.push("看了 " + media.videos + " 个动画");
  if (media.audios > 0) highlights.push("听了 " + media.audios + " 段音频");
  if (week.totals.stars > 0) highlights.push("获得 " + week.totals.stars + " 颗星");
  if (totalMinutes > 0) highlights.push("累计学习 " + totalMinutes + " 分钟");
  if (week.streak > 0) highlights.push("连续打卡 " + week.streak + " 天");
  if (ability.detail.read.books > 0) highlights.push("书架上有 " + ability.detail.read.books + " 本书");
  if (ability.detail.speak.recordings > 0)
    highlights.push("录了 " + ability.detail.speak.recordings + " 段跟读");
  if (ability.detail.phonics.stagesDone > 0)
    highlights.push("拼读过了 " + ability.detail.phonics.stagesDone + " 个阶段");

  // 一句话总结
  let headline: string;
  if (activeDays === 0) {
    headline = "这周还没开始，明天挑一件最简单的事做 5 分钟就行。";
  } else if (dayRatio >= 100) {
    headline =
      childName + " 这周达成目标了：" + activeDays + " 天有学习，共 " + totalMinutes + " 分钟，很稳。";
  } else if (dayRatio >= 60) {
    headline =
      childName + " 这周学了 " + activeDays + " 天，距离目标还差 " + (goals.weeklyDays - activeDays) + " 天。";
  } else {
    headline = "这周学了 " + activeDays + " 天。不追求每天做满，先保持连续性。";
  }

  // 给家长的话术（按最弱项）
  const tips: string[] = [];
  const weak = ability.weakest;
  if (weak === "listen") tips.push("听力偏弱：每天固定放 5 分钟音频，不用孩子跟读，先让耳朵熟。");
  if (weak === "speak") tips.push("口语偏弱：录一段跟读，比纠音更有用——孩子自己听回放会自己改。");
  if (weak === "read") tips.push("阅读偏弱：把目标降到「每天半本」，读完就停，别要求读透。");
  if (weak === "word") tips.push("词汇偏弱：高频词每天 5 个，看到能读出来就够，不用拼写。");
  if (weak === "phonics") tips.push("拼读偏弱：回到字母音，每天 5 分钟，宁可慢。" );

  if (tips.length === 0) {
    tips.push("各项都还不错，可以试着把每天时长从 " + goals.dailyMinutes + " 分钟往上加 5 分钟。");
  }
  tips.push("夸具体行为，别说「你真棒」——说「今天你读那本的时候没等我提醒」。");

  return {
    goals,
    media,
    progress: {
      activeDays,
      dayRatio,
      totalMinutes,
      minuteRatio,
      metDays,
    },
    headline,
    highlights,
    tips,
  };
}
