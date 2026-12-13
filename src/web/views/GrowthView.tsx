import { useEffect, useState } from "react";
import { api } from "../api.ts";
import type { WeekStats } from "../api.ts";

interface Props {
  onBack: () => void;
}

const WEEKDAY = ["日", "一", "二", "三", "四", "五", "六"];

function weekdayOf(date: string): string {
  const [y, m, d] = date.split("-").map(Number);
  return WEEKDAY[new Date(y, m - 1, d).getDay()];
}

function shortDate(date: string): string {
  const [, m, d] = date.split("-");
  return Number(m) + "/" + Number(d);
}

export default function GrowthView({ onBack }: Props) {
  const [stats, setStats] = useState<WeekStats | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api
      .week(7)
      .then(setStats)
      .catch((e: Error) => setError(e.message));
  }, []);

  if (error) {
    return (
      <>
        <button className="btn ghost" onClick={onBack}>
          ← 返回今日
        </button>
        <div className="banner error">{error}</div>
      </>
    );
  }

  if (!stats) return <div className="empty">加载中…</div>;

  const maxStars = Math.max(1, ...stats.days.map((d) => d.stars));
  const t = stats.totals;

  return (
    <>
      <div className="topbar">
        <button className="btn ghost" onClick={onBack}>
          ← 返回今日
        </button>
        <h1>最近 7 天</h1>
        <span className="spacer" />
        <span className="pill">
          🔥 连续 <b>{stats.streak}</b> 天
        </span>
      </div>

      <div className="stat-cards">
        <div className="stat-card">
          <b>{t.activeDays}</b>
          <span>学习天数</span>
        </div>
        <div className="stat-card">
          <b>{t.doneTasks}</b>
          <span>完成任务</span>
        </div>
        <div className="stat-card">
          <b>{t.stars}</b>
          <span>获得星星</span>
        </div>
        <div className="stat-card">
          <b>{t.minutes}</b>
          <span>总分钟</span>
        </div>
      </div>

      <h2 className="sec-title" style={{ marginTop: 22 }}>
        每天星星
      </h2>
      <div className="week-chart">
        {stats.days.map((d) => {
          const h = d.stars === 0 ? 3 : Math.round((d.stars / maxStars) * 100);
          return (
            <div className="week-col" key={d.date}>
              <div className="week-bar-wrap">
                <div
                  className={"week-bar" + (d.stars > 0 ? " has" : "")}
                  style={{ height: h + "%" }}
                  title={d.date + "  " + d.stars + " 星 · " + d.minutes + " 分钟"}
                />
              </div>
              <div className="week-count">{d.stars > 0 ? d.stars : ""}</div>
              <div className="week-label">
                {weekdayOf(d.date)}
                <br />
                <span style={{ opacity: 0.6 }}>{shortDate(d.date)}</span>
              </div>
            </div>
          );
        })}
      </div>

      <h2 className="sec-title" style={{ marginTop: 24 }}>
        时间分配
      </h2>
      <div className="stat-cards">
        <div className="stat-card">
          <b>{t.byKind.read}</b>
          <span>阅读（分钟）</span>
        </div>
        <div className="stat-card">
          <b>{t.byKind.listen}</b>
          <span>听力（分钟）</span>
        </div>
        <div className="stat-card">
          <b>{t.byKind.watch}</b>
          <span>动画（分钟）</span>
        </div>
      </div>

      {stats.bestDay && (
        <p className="saved-hint" style={{ marginTop: 18 }}>
          最好的一天：{shortDate(stats.bestDay.date)}，{stats.bestDay.stars} 颗星。
        </p>
      )}
    </>
  );
}
