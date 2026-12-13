import { useEffect, useState } from "react";
import { api, recordingUrl } from "../api.ts";
import type { AbilityPayload, CalendarPayload, RecordingRow, WeekStats, WeeklyReport } from "../api.ts";
import Radar from "../components/Radar.tsx";

const WEEKDAY = ["日", "一", "二", "三", "四", "五", "六"];

function weekdayOf(date: string): string {
  const [y, m, d] = date.split("-").map(Number);
  return WEEKDAY[new Date(y, m - 1, d).getDay()];
}

function shortDate(date: string): string {
  const [, m, d] = date.split("-");
  return Number(m) + "/" + Number(d);
}

export default function GrowthView({ onBack }: { onBack: () => void }) {
  const [stats, setStats] = useState<WeekStats | null>(null);
  const [cal, setCal] = useState<CalendarPayload | null>(null);
  const [recs, setRecs] = useState<RecordingRow[]>([]);
  const [ability, setAbility] = useState<AbilityPayload | null>(null);
  const [report, setReport] = useState<WeeklyReport | null>(null);
  const [editingGoal, setEditingGoal] = useState(false);
  const [gd, setGd] = useState(5);
  const [gm, setGm] = useState(15);
  const [error, setError] = useState<string | null>(null);

  const now = new Date();
  const [year, setYear] = useState(now.getFullYear());
  const [month, setMonth] = useState(now.getMonth() + 1);

  useEffect(() => {
    api
      .week(7)
      .then(setStats)
      .catch((e: Error) => setError(e.message));
    api
      .recordings()
      .then(setRecs)
      .catch(() => undefined);
    api
      .ability()
      .then(setAbility)
      .catch(() => undefined);
    api
      .weekReport()
      .then((r) => {
        setReport(r);
        setGd(r.goals.weeklyDays);
        setGm(r.goals.dailyMinutes);
      })
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    api
      .calendar(year, month)
      .then(setCal)
      .catch((e: Error) => setError(e.message));
  }, [year, month]);

  function shiftMonth(delta: number) {
    const d = new Date(year, month - 1 + delta, 1);
    setYear(d.getFullYear());
    setMonth(d.getMonth() + 1);
  }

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

  const maxStars = stats ? Math.max(1, ...stats.days.map((d) => d.stars)) : 1;
  const t = stats?.totals;

  return (
    <>
      <div className="topbar">
        <h1>记录统计</h1>
        <span className="spacer" />
        {stats && (
          <span className="pill">
            🔥 连续 <b>{stats.streak}</b> 天
          </span>
        )}
      </div>

      {report && (
        <section className="report-card">
          <div className="report-head">
            <b>本周小结</b>
            <button className="btn ghost" onClick={() => setEditingGoal((v) => !v)}>
              {editingGoal ? "收起" : "设置目标"}
            </button>
          </div>

          <p className="report-headline">{report.headline}</p>

          <div className="report-bars">
            <div>
              <div className="saved-hint">
                学习天数 {report.progress.activeDays} / {report.goals.weeklyDays}
              </div>
              <div className="bar">
                <i style={{ width: report.progress.dayRatio + "%" }} />
              </div>
            </div>
            <div>
              <div className="saved-hint">
                达标天数 {report.progress.metDays} / {report.goals.weeklyDays}（每天 {report.goals.dailyMinutes} 分钟）
              </div>
              <div className="bar">
                <i style={{ width: report.progress.minuteRatio + "%" }} />
              </div>
            </div>
          </div>

          {report.highlights.length > 0 && (
            <div className="tag-row" style={{ marginTop: 10 }}>
              {report.highlights.map((h) => (
                <span key={h} className="tag">
                  {h}
                </span>
              ))}
            </div>
          )}

          {report.tips.length > 0 && (
            <div className="report-tips">
              {report.tips.map((tp) => (
                <div key={tp}>💡 {tp}</div>
              ))}
            </div>
          )}

          {editingGoal && (
            <div className="row" style={{ marginTop: 12 }}>
              <label className="saved-hint">每周天数</label>
              <input
                type="number"
                min={1}
                max={7}
                className="search"
                style={{ marginBottom: 0, width: 80 }}
                value={gd}
                onChange={(e) => setGd(Number(e.target.value))}
              />
              <label className="saved-hint">每天分钟</label>
              <input
                type="number"
                min={5}
                max={120}
                className="search"
                style={{ marginBottom: 0, width: 90 }}
                value={gm}
                onChange={(e) => setGm(Number(e.target.value))}
              />
              <button
                className="btn primary"
                onClick={() => {
                  void api.setGoals({ weeklyDays: gd, dailyMinutes: gm }).then((g) => {
                    setReport((prev) => (prev ? { ...prev, goals: g } : prev));
                    setEditingGoal(false);
                  });
                }}
              >
                保存
              </button>
            </div>
          )}
        </section>
      )}
      {ability && (
        <>
          <h2 className="sec-title" style={{ marginTop: 4 }}>
            能力画像
            <span className="saved-hint" style={{ fontWeight: 400 }}>
              综合已有练习数据自动计算
            </span>
          </h2>
          <div className="ability-grid">
            <div className="ability-chart">
              <Radar scores={ability.ability.scores} />
            </div>
            <div className="ability-side">
              <div className="path-card">
                <div className="path-head">
                  <b>RAZ {ability.path.current}</b>
                  <span className="saved-hint">
                    {ability.path.remaining > 0
                      ? "距离 " + ability.path.target + " 级还差 " + ability.path.remaining + " 本"
                      : "已达成 " + ability.path.target + " 级门槛"}
                  </span>
                </div>
                <div className="bar">
                  <i style={{ width: ability.path.progress + "%" }} />
                </div>
                <div className="saved-hint" style={{ marginTop: 4 }}>
                  本级别已掌握 {ability.path.done} / {ability.path.need} 本
                </div>
              </div>

              <div className="ability-list">
                <div>
                  <span>最强</span>
                  <b>{ability.ability.strongest === "listen" ? "听力" : ability.ability.strongest === "speak" ? "口语" : ability.ability.strongest === "read" ? "阅读" : ability.ability.strongest === "word" ? "词汇" : "拼读"}</b>
                </div>
                <div>
                  <span>最弱</span>
                  <b>{
                    ability.ability.weakest === "listen" ? "听力" :
                    ability.ability.weakest === "speak" ? "口语" :
                    ability.ability.weakest === "read" ? "阅读" :
                    ability.ability.weakest === "word" ? "词汇" : "拼读"
                  }</b>
                </div>
              </div>

              {ability.assessment?.focus?.length ? (
                <div className="ability-focus">
                  <div className="saved-hint">测评建议</div>
                  <ul>
                    {ability.assessment.focus.map((f) => (
                      <li key={f}>{f}</li>
                    ))}
                  </ul>
                </div>
              ) : null}

              <button className="btn" onClick={() => { location.hash = "#/placement"; }}>
                {ability.assessment ? "重新测评" : "做一次定级测评"}
              </button>
            </div>
          </div>
        </>
      )}
      {stats && t && (
        <>
          <div className="stat-cards">
            <div className="stat-card">
              <b>{t.activeDays}</b>
              <span>近 7 天学习</span>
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
            最近 7 天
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

          <h2 className="sec-title" style={{ marginTop: 22 }}>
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
        </>
      )}

      {/* 日历热力图 */}
      <h2 className="sec-title" style={{ marginTop: 24 }}>
        打卡日历
      </h2>
      <div className="calendar">
        <div className="cal-head">
          <button className="btn ghost" onClick={() => shiftMonth(-1)}>
            ← 上月
          </button>
          <b>
            {year} 年 {month} 月
          </b>
          <button className="btn ghost" onClick={() => shiftMonth(1)}>
            下月 →
          </button>
        </div>

        <div className="cal-grid cal-week">
          {WEEKDAY.map((w) => (
            <div key={w} className="cal-wd">
              {w}
            </div>
          ))}
        </div>

        <div className="cal-grid">
          {Array.from({ length: cal?.firstWeekday ?? 0 }).map((_, i) => (
            <div key={"pad" + i} className="cal-cell empty" />
          ))}
          {(cal?.days ?? []).map((d) => {
            const level = d.stars === 0 ? 0 : d.stars <= 2 ? 1 : d.stars <= 4 ? 2 : d.stars <= 6 ? 3 : 4;
            return (
              <div
                key={d.date}
                className={"cal-cell lv" + level}
                title={d.date + "：" + d.done + " 项 · " + d.stars + " 星 · " + d.minutes + " 分钟"}
              >
                <span>{Number(d.date.slice(-2))}</span>
                {d.stars > 0 && <i>{d.stars}</i>}
              </div>
            );
          })}
        </div>

        {cal && (
          <div className="saved-hint" style={{ marginTop: 8 }}>
            本月：{cal.totals.activeDays} 天有学习 · {cal.totals.doneTasks} 项任务 · {cal.totals.stars} 颗星 ·{" "}
            {cal.totals.minutes} 分钟
          </div>
        )}
      </div>

      {/* 录音 */}
      <h2 className="sec-title" style={{ marginTop: 24 }}>
        跟读录音（{recs.length}）
      </h2>
      {recs.length === 0 ? (
        <div className="empty" style={{ padding: "24px 10px" }}>
          还没有录音。在书里点「开始录音」录一段试试。
        </div>
      ) : (
        <ul className="rec-list">
          {recs.map((r) => (
            <li key={r.id}>
              <span>{r.created_at}</span>
              <span className="saved-hint">{r.label ?? ""}</span>
              <audio src={recordingUrl(r.id)} controls preload="none" />
            </li>
          ))}
        </ul>
      )}

      <div className="row" style={{ marginTop: 22 }}>
        <button className="btn ghost" onClick={onBack}>
          ← 返回今日
        </button>
      </div>
    </>
  );
}
