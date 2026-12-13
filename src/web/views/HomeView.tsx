import type { TodayPayload, TodayTask } from "../api.ts";

interface Props {
  today: TodayPayload | null;
  loading: boolean;
  error: string | null;
  onOpenItem: (itemId: string) => void;
  onBrowse: () => void;
  onGrowth: () => void;
  onToggle: (taskId: string, done: boolean) => void;
  onRetry: () => void;
}

function TaskCard({
  task,
  onOpen,
  onToggle,
}: {
  task: TodayTask;
  onOpen: () => void;
  onToggle: () => void;
}) {
  const hasTarget = !!task.target;
  const canClick = hasTarget || task.id === "phonics";

  return (
    <div
      className={"task" + (task.done ? " is-done" : "")}
      role="button"
      tabIndex={canClick ? 0 : -1}
      aria-disabled={!canClick}
      onClick={() => {
        if (!canClick) return;
        if (hasTarget) onOpen();
        else onToggle();
      }}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          if (canClick) (hasTarget ? onOpen() : onToggle());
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
            {task.levelFallback && task.target.level ? (
              <span className="badge">{task.target.level}</span>
            ) : null}
          </>
        ) : task.id === "phonics" ? (
          "点一下即算完成"
        ) : (
          "素材库里还没有对应的内容"
        )}
      </div>

      <div className="hint">{task.hint}</div>

      {task.done ? (
        <span className="check" aria-label="已完成">
          ✓
        </span>
      ) : (
        canClick && (
          <button
            className="check"
            style={{ background: "#e6e8ee", color: "#7a8194" }}
            title="标记完成"
            onClick={(e) => {
              e.stopPropagation();
              onToggle();
            }}
          >
            ✓
          </button>
        )
      )}
    </div>
  );
}

export default function HomeView({
  today,
  loading,
  error,
  onOpenItem,
  onBrowse,
  onGrowth,
  onToggle,
  onRetry,
}: Props) {
  if (loading && !today) {
    return <div className="empty">正在准备今天的任务…</div>;
  }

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

  return (
    <>
      <div className="topbar">
        <h1>今天做什么 · {child.name}</h1>
        <span className="spacer" />
        <span className="pill stars">
          ⭐ <b>{stats.starsToday}</b> / 累计 {stats.starsTotal}
        </span>
        <span className="pill">
          🔥 连续 <b>{stats.streak}</b> 天
        </span>
      </div>

      {error && (
        <div className="banner warn">
          刷新失败，显示的是上次的数据：{error}
          <button className="btn ghost" style={{ marginLeft: 10 }} onClick={onRetry}>
            重试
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
          <div style={{ fontSize: 15, color: "var(--ink)", marginBottom: 10 }}>
            素材库里还没有内容
          </div>
          <div>
            把 PDF / MP3 / MP4 放进 <code>media/</code> 目录，然后运行
          </div>
          <div style={{ margin: "10px 0" }}>
            <code>npm run scan</code>
          </div>
          <div style={{ fontSize: 12 }}>
            扫完后刷新这个页面，任务卡会自动分配今天要读的书
          </div>
        </div>
      )}

      <div className="tasks">
        {tasks.map((t) => (
          <TaskCard
            key={t.id}
            task={t}
            onOpen={() => t.target && onOpenItem(t.target.itemId)}
            onToggle={() => onToggle(t.id, !t.done)}
          />
        ))}
      </div>

      <div className="row" style={{ marginTop: 18 }}>
        <button className="btn" onClick={onBrowse}>
          打开书架
        </button>
        <button className="btn" onClick={onGrowth}>
          看看成长
        </button>
        <span className="saved-hint">每天 5 项，做完大约 15–20 分钟</span>
      </div>
    </>
  );
}
