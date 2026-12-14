import { useEffect, useMemo, useState } from "react";
import { api } from "../api.ts";
import type { ShelfBooksPayload, ShelfSeriesSummary, ShelfSummary } from "../api.ts";

/** 级别短名：RAZ AA → AA，ORT 3 → 3 阶 */
function shortLevel(lv: string): string {
  return lv.replace(/^RAZ\s*/i, "").replace(/^ORT\s*/i, "").replace(/^OPW\s*/i, "");
}

function levelLabel(lv: string): string {
  if (/^ort/i.test(lv)) return lv.replace(/^ort\s*/i, "") + " 阶";
  return lv.replace(/^raz\s*/i, "").replace(/^RAZ$/i, "RAZ");
}

function pct(a: number, b: number): number {
  return b > 0 ? Math.round((a / b) * 100) : 0;
}

export default function ShelfView({
  onBack,
  onOpenItem,
}: {
  onBack: () => void;
  onOpenItem?: (itemId: string) => void;
}) {
  const [summary, setSummary] = useState<ShelfSummary | null>(null);
  const [seriesIdx, setSeriesIdx] = useState(0);
  const [level, setLevel] = useState<string | null>(null);
  const [data, setData] = useState<ShelfBooksPayload | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  /* 载入总览 */
  useEffect(() => {
    api
      .shelfSummary()
      .then((s) => {
        setSummary(s);
        // 默认选第一个有未读书的级别
        const first = s.series[0];
        if (first) {
          const lv = first.levels.find((l) => l.finished < l.total) ?? first.levels[0];
          setLevel(lv ? lv.level : null);
        }
      })
      .catch((e: Error) => setError(e.message));
  }, []);

  const series: ShelfSeriesSummary | undefined = summary?.series[seriesIdx];

  /* 切系列时自动选一个级别 */
  useEffect(() => {
    if (!series) return;
    const exists = series.levels.some((l) => l.level === level);
    if (!exists) {
      const lv = series.levels.find((l) => l.finished < l.total) ?? series.levels[0];
      setLevel(lv ? lv.level : null);
    }
  }, [seriesIdx, series, level]);

  /* 载入该级别下的书 */
  useEffect(() => {
    if (!series || !level) {
      setData(null);
      return;
    }
    let alive = true;
    setLoading(true);
    api
      .shelfBooks(series.id, level)
      .then((d) => alive && setData(d))
      .catch((e: Error) => alive && setError(e.message))
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, [series, level]);

  const currentLevelInfo = series?.levels.find((l) => l.level === level);
  const nextUnread = useMemo(() => data?.books.find((b) => b.finished === 0) ?? null, [data]);
  const dueBooks = useMemo(() => (data?.books ?? []).filter((b) => b.dueDays !== null), [data]);

  if (error) return <div className="banner error">{error}</div>;
  if (!summary) return <div className="empty">加载中…</div>;
  if (!summary.series.length) return <div className="empty">书架还是空的</div>;

  return (
    <>
      <div className="topbar">
        <h1>我的书架</h1>
        <span className="spacer" />
        <span className="pill">
          <b>{summary.totals.books}</b> 本
        </span>
        <span className="pill">
          已读 <b>{summary.totals.finished}</b>
        </span>
      </div>

      {/* 系列切换 */}
      <div className="nav" style={{ marginBottom: 12 }}>
        {summary.series.map((s, i) => (
          <button key={s.id} className={seriesIdx === i ? "on" : ""} onClick={() => setSeriesIdx(i)}>
            {s.name}
            <span className="chip-sub">
              {s.finished}/{s.total}
            </span>
          </button>
        ))}
      </div>

      {/* 级别导航：每个级别带进度条 */}
      {series && (
        <div className="level-bar">
          {series.levels.map((l) => {
            const p = pct(l.finished, l.total);
            return (
              <button
                key={l.level}
                className={"level-chip" + (level === l.level ? " on" : "") + (p === 100 ? " done" : "")}
                onClick={() => setLevel(l.level)}
                title={`${l.level}：已读 ${l.finished} / 共 ${l.total}`}
              >
                <span className="level-name">{levelLabel(l.level)}</span>
                <span className="level-count">
                  {l.finished}/{l.total}
                </span>
                <span className="level-progress">
                  <i style={{ width: p + "%" }} />
                </span>
              </button>
            );
          })}
        </div>
      )}

      {/* 当前级别概览 + 快速入口 */}
      {series && currentLevelInfo && (
        <div className="level-head">
          <div>
            <b>{currentLevelInfo.level}</b>
            <span className="saved-hint" style={{ marginLeft: 8 }}>
              已读 {currentLevelInfo.finished} / 共 {currentLevelInfo.total}
              {currentLevelInfo.mastered > 0 && " · 掌握 " + currentLevelInfo.mastered}
            </span>
          </div>
          <span className="spacer" />
          {dueBooks.length > 0 && (
            <span className="tag warm">待复习 {dueBooks.length}</span>
          )}
          {nextUnread && onOpenItem && (
            <button className="btn primary" onClick={() => onOpenItem(nextUnread.itemId)}>
              继续读：{nextUnread.title}
            </button>
          )}
        </div>
      )}

      {loading && <div className="empty">加载中…</div>}

      {/* 书列表 */}
      {data && (
        <>
          {dueBooks.length > 0 && (
            <section className="vault-block" style={{ marginBottom: 14 }}>
              <h2 className="sec-title">该复习了（{dueBooks.length}）</h2>
              <ul className="book-grid">
                {dueBooks.map((b) => (
                  <li key={b.bookId} className="book-card due">
                    <div className="book-title">{b.title}</div>
                    <div className="book-meta">
                      <span className="tag lv">{b.level}</span>
                      <span className="due-text">逾期 {b.dueDays} 天</span>
                    </div>
                    <button className="btn primary small" onClick={() => onOpenItem?.(b.itemId)}>
                      复习
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )}

          <ul className="book-grid">
            {data.books.map((b) => (
              <li key={b.bookId} className={"book-card" + (b.finished ? " read" : "")}>
                <div className="book-title">{b.title}</div>
                <div className="book-meta">
                  <span className="tag lv">{b.level}</span>
                  {b.finished ? (
                    <span className="tag ok">已读 {b.readCount} 遍</span>
                  ) : (
                    <span className="tag">还没读</span>
                  )}
                  {b.dueDays !== null && <span className="due-text">逾期 {b.dueDays} 天</span>}
                </div>
                <button
                  className={"btn small " + (b.finished ? "ghost" : "primary")}
                  onClick={() => onOpenItem?.(b.itemId)}
                >
                  {b.finished ? "再读一遍" : "开始读"}
                </button>
              </li>
            ))}
          </ul>
        </>
      )}

      {data && data.books.length === 0 && <div className="empty">这个级别下还没有书</div>}

      <p className="saved-hint" style={{ marginTop: 18 }}>
        读完会自动记录遍数和下次复习时间。读满 3 遍算掌握。
      </p>
    </>
  );
}
