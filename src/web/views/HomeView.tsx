import { useEffect, useRef, useState } from "react";
import { api } from "../api.ts";
import type { BookRow, TodayPayload, TodayTask } from "../api.ts";

interface Props {
  today: TodayPayload | null;
  loading: boolean;
  error: string | null;
  /** 小朋友模式：收起家长向的数字（本周目标、累计时长等） */
  kidMode?: boolean;
  onOpenItem: (itemId: string) => void;
  onBrowse: () => void;
  onGrowth: () => void;
  onOpenBooks: () => void;
  /** 去练高频词（原来错连到「资源地图」了） */
  onSight: () => void;
  onToggle: (taskId: string, done: boolean) => void;
  onRetry: () => void;
  /** 跳到指定菜单（拼读闯关 / 高频词） */
  onNavigate: (tab: "phonics" | "sight") => void;
}

/** 这些任务没有具体书目，点一下跳到对应菜单去做，做完自动勾上 */
const LINK_TASKS: Record<string, { tab: "phonics" | "sight"; go: string }> = {
  phonics: { tab: "phonics", go: "去拼读闯关" },
  sight: { tab: "sight", go: "去学高频词" },
};

/** 「今天先做这个」下面那句人话：告诉孩子点进去以后干什么 */
const START_NOTE: Record<string, string> = {
  read: "点「播放整本音频」→ 自己翻页 → 最后点「我读完了」",
  phonics: "会读的词点一下，攒满 8 个就过关",
  sight: "点词听发音，认识的打个勾",
  video: "点开看一集，看完自动打勾",
};

function TaskCard({
  task,
  onOpen,
  onToggle,
  onNavigate,
  canUndo,
}: {
  task: TodayTask;
  onOpen: () => void;
  onToggle: () => void;
  onNavigate: (tab: "phonics" | "sight") => void;
  /** 已完成时能不能点 ✓ 撤销（家长模式可以；小朋友模式防止误点） */
  canUndo?: boolean;
}) {
  const link = LINK_TASKS[task.id] ?? null;
  const hasTarget = !!task.target;
  const canClick = hasTarget || !!link;

  return (
    <div
      className={"task" + (task.done ? " is-done" : "")}
      role="button"
      tabIndex={canClick ? 0 : -1}
      aria-disabled={!canClick}
      onClick={() => {
        if (!canClick) return;
        if (hasTarget) onOpen();
        else if (link) onNavigate(link.tab);
      }}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          if (hasTarget) onOpen();
          else if (link) onNavigate(link.tab);
        }
      }}
      style={{ cursor: canClick ? "pointer" : "not-allowed" }}
    >
      <div className="task-head">
        <span className="icon">{task.icon}</span>
        <span className="name">{task.name}</span>
        <span className="mins">{task.minutes} 分钟</span>
      </div>

      <div className="target">
        {task.target ? (
          <>
            {task.target.title}
            {task.levelFallback && task.target.level ? <span className="badge">{task.target.level}</span> : null}
          </>
        ) : link ? (
          link.go
        ) : (
          "素材库里还没有对应的内容"
        )}
      </div>

      {task.steps && task.steps.length > 0 ? (
        <div className="task-steps">
          {task.steps.map((s, i) => (
            <span key={s.id} className={"tstep" + (s.done ? " done" : "")}>
              <i>{s.done ? "✓" : i + 1}</i>
              {s.name}
            </span>
          ))}
        </div>
      ) : (
        <div className="hint">{task.hint}</div>
      )}

      {/* 右下角：✓ 手动标记完成（加 1 颗星）/ 已完成后可撤销 + → 去打开 */}
      <div className="task-actions">
        {!task.done && (
          <button
            type="button"
            className="check mark"
            title="标记完成（+1 颗星）"
            aria-label="标记完成"
            onClick={(e) => {
              e.stopPropagation();
              onToggle();
            }}
          >
            ✓
          </button>
        )}
        {task.done ? (
          canUndo ? (
            <button
              type="button"
              className="check"
              title="已完成 · 点一下撤销（-1 颗星）"
              aria-label="已完成，点一下撤销"
              onClick={(e) => {
                e.stopPropagation();
                onToggle();
              }}
            >
              ✓
            </button>
          ) : (
            <span className="check" aria-label="已完成">
              ✓
            </span>
          )
        ) : canClick ? (
          <span
            className="check go"
            title={link ? "去对应菜单完成，完成会自动勾上" : task.steps && task.steps.length > 0 ? "去书里做（做完会自动打勾）" : "去完成，做完自动勾上"}
          >
            →
          </span>
        ) : null}
      </div>
    </div>
  );
}

/** 全部完成时撒花：纯 CSS 动画，不引库 */
function Confetti() {
  const items = useRef(
    Array.from({ length: 24 }).map(() => ({
      left: Math.random() * 100,
      delay: Math.random() * 0.9,
      dur: 1.6 + Math.random() * 1.2,
      emoji: ["🎉", "⭐", "✨", "🌈", "🎊"][Math.floor(Math.random() * 5)],
    }))
  );

  return (
    <div className="confetti" aria-hidden>
      {items.current.map((c, i) => (
        <span
          key={i}
          style={{
            left: c.left + "%",
            animationDelay: c.delay + "s",
            animationDuration: c.dur + "s",
          }}
        >
          {c.emoji}
        </span>
      ))}
    </div>
  );
}

export default function HomeView({
  today,
  loading,
  error,
  kidMode = false,
  onOpenItem,
  onBrowse,
  onGrowth,
  onOpenBooks,
  onSight,
  onToggle,
  onRetry,
  onNavigate,
}: Props) {
  const [celebrate, setCelebrate] = useState(false);
  const wasAllDone = useRef(false);

  useEffect(() => {
    if (today?.stats.allDone && !wasAllDone.current) {
      setCelebrate(true);
      const t = window.setTimeout(() => setCelebrate(false), 3200);
      wasAllDone.current = true;
      return () => window.clearTimeout(t);
    }
    if (!today?.stats.allDone) wasAllDone.current = false;
    return undefined;
  }, [today?.stats.allDone]);

  if (loading && !today) return <div className="empty">正在准备今天的任务…</div>;

  if (error && !today) {
    return (
      <div className="banner error">
        连不上服务：{error}
        <div style={{ marginTop: 10 }}>
          <button className="btn" onClick={onRetry}>
            重试
          </button>
        </div>
      </div>
    );
  }

  if (!today) return <div className="empty">暂无数据</div>;

  const { tasks, stats, child } = today;
  const hasMedia = tasks.some((t) => !!t.target);
  const pct = stats.total ? Math.round((stats.done / stats.total) * 100) : 0;
  const nextTask = tasks.find((t) => !t.done) ?? null;
  function startTask(t: TodayTask) {
    if (t.target) onOpenItem(t.target.itemId);
    else if (t.link) onNavigate(t.link);
  }

  return (
    <>
      {celebrate && <Confetti />}

      <div className="topbar">
        <h1>今天做什么 · {child.name}</h1>
        <span className="spacer" />
        {kidMode ? (
          <span className="pill stars">
            ⭐ <b>{stats.starsToday}</b> 颗星
          </span>
        ) : (
          <>
            <span className="pill stars">
              ⭐ <b>{stats.starsToday}</b> / 累计 {stats.starsTotal}
            </span>
            <span className="pill">
              🔥 连续 <b>{stats.streak}</b> 天
            </span>
          </>
        )}
      </div>

      {error && (
        <div className="banner warn">
          刷新失败，显示的是上次的数据：{error}
          <button className="btn ghost" style={{ marginLeft: 10 }} onClick={onRetry}>
            重试
          </button>
        </div>
      )}

      {/* 今天先做这个：一句话 + 一个大按钮，孩子不用自己挑 */}
      {!stats.allDone && nextTask && (
        <div className="today-start">
          <div className="today-start-main">
            <div className="today-start-kicker">今天先做这个</div>
            <div className="today-start-title">
              {nextTask.icon} {nextTask.name}
              {nextTask.target ? <span className="today-start-t">：{nextTask.target.title}</span> : null}
            </div>
            <div className="today-start-note">{START_NOTE[nextTask.id] ?? ""}</div>
          </div>
          <button className="btn primary today-start-btn" onClick={() => startTask(nextTask)}>
            ▶ 开始
          </button>
        </div>
      )}

      {stats.allDone ? (
        <div className="done-banner">
          🎉 今天全部完成！获得 {stats.starsToday} 颗星，已连续 {stats.streak} 天。休息一下，明天继续。
        </div>
      ) : (
        <div className="hero">
          <div className="progress">
            <div className="label">
              今日进度 {stats.done} / {stats.total}
            </div>
            <div className="bar">
              <i style={{ width: pct + "%" }} />
            </div>
          </div>
          <button className="btn" onClick={onBrowse}>
            书架
          </button>
        </div>
      )}

      {!hasMedia && (
        <div className="empty">
          <div style={{ fontSize: 15, color: "var(--ink)", marginBottom: 10 }}>素材库里还没有内容</div>
          <div>
            去左侧「资料库」添加你的素材目录并扫描，或者把文件放进 <code>media/</code> 后运行 <code>npm run scan</code>
          </div>
          <div style={{ fontSize: 12, marginTop: 8 }}>有素材后，任务卡会自动分配今天要读的书</div>
        </div>
      )}

      <div className="tasks">
        {tasks.map((t) => (
          <TaskCard
            key={t.id}
            task={t}
            onOpen={() => t.target && onOpenItem(t.target.itemId)}
            onToggle={() => onToggle(t.id, !t.done)}
            onNavigate={onNavigate}
            canUndo={!kidMode}
          />
        ))}
      </div>

      {!kidMode && today && (today.goals || today.week) && (
        <div className="goal-strip">
          {today.week && (
            <span className="goal-item">
              本周 <b>{today.week.days}</b> / {today.goals?.weeklyDays ?? 5} 天
              <i className="goal-bar">
                <em
                  style={{
                    width:
                      Math.min(
                        100,
                        Math.round(
                          (today.week.days / Math.max(1, today.goals?.weeklyDays ?? 5)) * 100
                        )
                      ) + "%",
                  }}
                />
              </i>
            </span>
          )}
          {today.week && <span className="goal-item">累计 {today.week.minutes} 分钟</span>}
          {today.week?.strip && (
            <span className="week-strip" title="最近 7 天">
              {today.week.strip.map((d) => (
                <i
                  key={d.date}
                  className={d.done ? "on" : ""}
                  title={d.date + (d.done ? " 已完成" : " 未完成")}
                />
              ))}
            </span>
          )}
          {today.stats && <span className="goal-item">连续 {today.stats.streak} 天</span>}
        </div>
      )}

      {today?.review && today.review.length > 0 && (
        <section className="review-box" style={{ marginTop: 16 }}>
          <div className="review-head">
            <h2 className="sec-title">
              📚 该复习了 <span className="review-count">{today.review.length} 本</span>
            </h2>
            <button className="btn primary big" onClick={() => onOpenItem(today.review![0].itemId)}>
              ▶ 开始复习
            </button>
          </div>
          <p className="saved-hint" style={{ margin: "2px 0 8px" }}>
            点「开始复习」从 <b>{today.review[0].title}</b> 开始，一本一本轮着来，读完一本自动带你去下一本。
          </p>
          <ul className="review-list">
            {today.review.map((b, i) => (
              <li key={b.bookId}>
                <button className="review-item" onClick={() => onOpenItem(b.itemId)}>
                  <span className="review-num">{i + 1}</span>
                  <span className="review-title">{b.title}</span>
                  <span className="tag lv">{b.level}</span>
                  <span className="saved-hint">已读 {b.readCount} 遍</span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      {today?.review && today.review.length === 0 && today.reviewSoon && today.reviewSoon.length > 0 && (
        <section style={{ marginTop: 16 }}>
          <h2 className="sec-title">
            该复习了
            <span className="saved-hint" style={{ fontWeight: 400 }}>
              今天没有到期的；快到的这几本：
            </span>
          </h2>
          <ul className="review-list">
            {today.reviewSoon.map((b) => (
              <li key={b.bookId}>
                <button className="review-item" onClick={() => onOpenItem(b.itemId)}>
                  <span className="review-title">{b.title}</span>
                  <span className="tag lv">{b.level}</span>
                  <span className="tag warm">{b.daysLeft === 1 ? "明天" : b.daysLeft + " 天后"}复习</span>
                  <span className="saved-hint">已读 {b.readCount} 遍</span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      {today?.recommend && today.recommend.series.length > 0 && (
        <section style={{ marginTop: 22 }}>
          <h2 className="sec-title">
            今天推荐读
            <span className="saved-hint" style={{ fontWeight: 400 }}>
              按 {today.child.level} 级 · 各体系适配书目
            </span>
          </h2>
          <div className="rec-grid">
            {today.recommend.series.map((s) => (
              <div key={s.seriesId} className="rec-card">
                <div className="rec-head">
                  <b>{s.seriesName}</b>
                  <span className="tag lv">{s.bestLevel ?? "—"}</span>
                </div>
                <div className="rec-progress">
                  这一级已读 {s.levelFinished}/{s.levelTotal}
                </div>
                <ul className="rec-books">
                  {s.books.map((b) => (
                    <li key={b.bookId}>
                      <button className="rec-book" onClick={() => onOpenItem(b.itemId)}>
                        <span className="rec-book-title">{b.title}</span>
                        {b.finished ? (
                          <span className="tag ok">读过</span>
                        ) : (
                          <span className="tag">新</span>
                        )}
                      </button>
                    </li>
                  ))}
                </ul>
                <button className="btn ghost small rec-more" onClick={onOpenBooks}>
                  查看 {s.seriesName} 全部 →
                </button>
              </div>
            ))}
          </div>
        </section>
      )}
      <div className="row" style={{ marginTop: 18 }}>
        <button className="btn" onClick={onBrowse}>
          打开书架
        </button>
        {!kidMode && (
          <button className="btn" onClick={onGrowth}>
            看看成长
          </button>
        )}
        <button className="btn" onClick={onSight}>
          去练高频词
        </button>
        <span className="saved-hint">
          每天 {today?.tasks.length ?? 0} 项，做完大约 {today?.tasks.reduce((n, t) => n + t.minutes, 0) ?? 0} 分钟
        </span>
      </div>
    </>
  );
}
