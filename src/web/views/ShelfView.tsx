import { useEffect, useMemo, useState } from "react";
import { api } from "../api.ts";
import type { ShelfBooksPayload, ShelfSeriesSummary, ShelfSummary } from "../api.ts";

/** 由级别名算一个稳定的色相，让同级书封面颜色一致、跨级有区分 */
function coverHue(level: string | null): number {
  const s = level ?? "x";
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) % 360;
  return h;
}

/**
 * 书封：优先用从 PDF 首页抠出来的真实封面（/covers/:itemId），
 * 拿不到就退回「级别配色 + 首字母」的生成封面。
 */
function BookCover({
  title,
  level,
  itemId,
}: {
  title: string;
  level: string | null;
  itemId?: string;
}) {
  const [imgOk, setImgOk] = useState(true);
  // 色相基调用级别定（同级别一眼认得出），再按书名微调 ±18，
  // 否则一整屏都是同一个颜色，孩子分不出书。
  const base = coverHue(level);
  let h = 0;
  for (let i = 0; i < title.length; i++) h = (h * 31 + title.charCodeAt(i)) % 36;
  const hue = (base + h - 18 + 360) % 360;
  const initial = (title.replace(/[^A-Za-z0-9]/g, "")[0] ?? "?").toUpperCase();
  const hasReal = itemId && imgOk;
  return (
    <div
      className="cover"
      style={{
        background:
          "linear-gradient(150deg, hsl(" + hue + " 68% 68%), hsl(" + ((hue + 28) % 360) + " 60% 46%))",
      }}
    >
      {hasReal ? (
        <img
          className="cover-img"
          src={"/covers/" + encodeURIComponent(itemId!)}
          alt=""
          loading="lazy"
          onError={() => setImgOk(false)}
        />
      ) : (
        <span className="cover-letter">{initial}</span>
      )}
      <span className="cover-level">{level ?? ""}</span>
    </div>
  );
}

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
  initialLevel,
}: {
  onBack: () => void;
  onOpenItem?: (itemId: string) => void;
  initialLevel?: string;
}) {
  const [summary, setSummary] = useState<ShelfSummary | null>(null);
  /** 类目 tab：分级读物 / 动画绘本 / 教材 */
  const [kind, setKind] = useState<string>("");
  const [seriesIdx, setSeriesIdx] = useState(0);
  const [level, setLevel] = useState<string | null>(null);
  const [data, setData] = useState<ShelfBooksPayload | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [q, setQ] = useState("");
  const [search, setSearch] = useState<ShelfBooksPayload | null>(null);
  const [refresh, setRefresh] = useState(0);
  const [filter, setFilter] = useState<"all" | "unread" | "read" | "due" | "mastered">("all");
  /** 刚点过「升到下一级」→ 隐藏升级提示 & 显示回执 */
  const [upgraded, setUpgraded] = useState<string | null>(null);

  /** 把孩子的「当前级别」改成下一级（明天的今日任务/推荐读会按新级别来） */
  async function upgradeTo(next: string) {
    const lv = levelLabel(next);
    try {
      await api.updateChild({ level: lv });
      setUpgraded(lv);
    } catch (e) {
      setError("升级失败：" + (e as Error).message);
    }
  }

  /* 载入总览 */
  useEffect(() => {
    api
      .shelfSummary()
      .then((s) => {
        setSummary(s);
        if (initialLevel) {
          const hit = s.series.find((x) => x.levels.some((l) => l.level === initialLevel));
          if (hit) {
            const inKind = s.series.filter((x) => x.kind === hit.kind);
            setKind(hit.kind);
            setSeriesIdx(Math.max(0, inKind.findIndex((x) => x.id === hit.id)));
            setLevel(initialLevel);
            return;
          }
        }
        // 默认选第一个有未读书的级别
        const first = s.series[0];
        if (first) setKind(first.kind);
        if (first) {
          const lv = first.levels.find((l) => l.finished < l.total) ?? first.levels[0];
          setLevel(lv ? lv.level : null);
        }
      })
      .catch((e: Error) => setError(e.message));
  }, []);

  const kinds = useMemo(() => {
    const seen: string[] = [];
    for (const s of summary?.series ?? []) if (!seen.includes(s.kind)) seen.push(s.kind);
    return seen;
  }, [summary]);
  const kindSeries = useMemo(
    () => (summary?.series ?? []).filter((s) => s.kind === kind),
    [summary, kind]
  );
  const series: ShelfSeriesSummary | undefined = kindSeries[seriesIdx];

  function pickKind(k: string) {
    setKind(k);
    setSeriesIdx(0);
    setLevel(null);
    setFilter("all");
  }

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
  }, [series, level, refresh]);

  // 搜索：跨级别查，输入停止 300ms 再发请求
  useEffect(() => {
    const kw = q.trim();
    if (!kw || !series) {
      setSearch(null);
      return;
    }
    let alive = true;
    const t = window.setTimeout(() => {
      api
        .shelfBooks(series.id, "", kw)
        .then((d) => alive && setSearch(d))
        .catch(() => undefined);
    }, 300);
    return () => {
      alive = false;
      window.clearTimeout(t);
    };
  }, [q, series]);

  /** 标记已掌握：不再进复习队列 */
  async function markMastered(bookId: string) {
    try {
      await api.setMastered(bookId, true);
      setRefresh((x) => x + 1);
    } catch (e) {
      setError((e as Error).message);
    }
  }

  const currentLevelInfo = series?.levels.find((l) => l.level === level);
  const nextUnread = useMemo(() => data?.books.find((b) => b.finished === 0) ?? null, [data]);
  const dueBooks = useMemo(() => (data?.books ?? []).filter((b) => b.dueDays !== null), [data]);
  const filterCounts = useMemo(() => {
    const bs = data?.books ?? [];
    return {
      all: bs.length,
      unread: bs.filter((b) => b.finished === 0).length,
      read: bs.filter((b) => b.finished === 1).length,
      due: bs.filter((b) => b.dueDays !== null).length,
      mastered: bs.filter((b) => b.mastered === 1).length,
    };
  }, [data]);
  const filteredBooks = useMemo(() => {
    const bs = data?.books ?? [];
    if (filter === "unread") return bs.filter((b) => b.finished === 0);
    if (filter === "read") return bs.filter((b) => b.finished === 1);
    if (filter === "due") return bs.filter((b) => b.dueDays !== null);
    if (filter === "mastered") return bs.filter((b) => b.mastered === 1);
    return bs;
  }, [data, filter]);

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

      {/* 类目切换：分级读物 / 动画绘本 / 教材 */}
      {kinds.length > 1 && (
        <div className="kind-tabs">
          {kinds.map((k) => {
            const n = (summary?.series ?? []).filter((s) => s.kind === k).reduce((a, s) => a + s.total, 0);
            return (
              <button key={k} className={"kind-tab" + (kind === k ? " on" : "")} onClick={() => pickKind(k)}>
                {k}
                <span className="chip-sub">{n}</span>
              </button>
            );
          })}
        </div>
      )}

      {/* 系列切换 */}
      <div className="nav" style={{ marginBottom: 12 }}>
        {kindSeries.map((s, i) => (
          <button
            key={s.id}
            className={seriesIdx === i ? "on" : ""}
            onClick={() => {
              setSeriesIdx(i);
              setFilter("all");
            }}
          >
            {s.name}
            <span className="chip-sub">
              {s.finished}/{s.total}
            </span>
          </button>
        ))}
      </div>

      <input
        className="search"
        placeholder={"在 " + (series?.name ?? "") + " 里搜书名或级别"}
        value={q}
        onChange={(e) => setQ(e.target.value)}
      />

      {/* 级别导航：每个级别带进度条（只有 1 个级别时不用显示） */}
      {series && series.levels.length > 1 && (
        <div className="level-bar">
          {series.levels.map((l) => {
            const p = pct(l.finished, l.total);
            return (
              <button
                key={l.level}
                className={"level-chip" + (level === l.level ? " on" : "") + (p === 100 ? " done" : "")}
                onClick={() => {
                  setLevel(l.level);
                  setFilter("all");
                }}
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
      {!search && series && currentLevelInfo && (
        <div className="level-head">
          <div>
            <b>{currentLevelInfo.level === "未分级" ? "全部" : currentLevelInfo.level}</b>
            <span className="saved-hint" style={{ marginLeft: 8 }}>
              已读 {currentLevelInfo.finished} / 共 {currentLevelInfo.total}
              {currentLevelInfo.mastered > 0 && " · 掌握 " + currentLevelInfo.mastered}
            </span>
          </div>
          <span className="spacer" />
          {dueBooks.length > 0 && (
            <span className="tag warm">待复习 {dueBooks.length}</span>
          )}
          {series.suggestUpgrade && !upgraded && (
            <button
              type="button"
              className="btn small"
              title="把孩子的『当前级别』改成下一级（今天的书不变，明天起按新级别选题）"
              onClick={() => void upgradeTo(series.suggestUpgrade!)}
            >
              🎉 可以升 {levelLabel(series.suggestUpgrade)} 了 · 点此升级 ↑
            </button>
          )}
          {upgraded && (
            <span className="tag ok" title="已写回孩子档案的『当前级别』">
              已升到 RAZ {upgraded} ↑ 明天按新级别选题
            </span>
          )}
          {nextUnread && onOpenItem && (
            <button className="btn primary" onClick={() => onOpenItem(nextUnread.itemId)}>
              继续读：{nextUnread.title}
            </button>
          )}
        </div>
      )}

      {/* 快速筛选：还没读 / 已读 / 该复习 / 已掌握 */}
      {!search && data && (
        <div className="tag-row" style={{ marginBottom: 10 }}>
          {(
            [
              ["all", "全部", filterCounts.all],
              ["unread", "还没读", filterCounts.unread],
              ["read", "已读", filterCounts.read],
              ["due", "该复习", filterCounts.due],
              ["mastered", "已掌握", filterCounts.mastered],
            ] as const
          ).map(([id, label, n]) => (
            <button
              key={id}
              className={"chip" + (filter === id ? " on" : "")}
              onClick={() => setFilter(id)}
            >
              {label} <span className="chip-sub">{n}</span>
            </button>
          ))}
        </div>
      )}

      {search && (
        <>
          <p className="saved-hint" style={{ marginTop: -4 }}>
            找到 {search.total} 本{q.trim() ? "（搜索： " + q.trim() + "）" : ""}
          </p>
          <ul className="book-grid">
            {search.books.map((b) => (
              <li
                key={b.bookId}
                className={"book-card" + (b.finished ? " read" : "")}
                onClick={() => onOpenItem?.(b.itemId)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") onOpenItem?.(b.itemId);
                }}
              >
                <BookCover title={b.title} level={b.level} itemId={b.itemId} />
                <div className="book-title">{b.title}</div>
                <div className="book-meta">
                  <span className="tag lv">{b.level}</span>
                  {b.finished ? <span className="tag ok">已读</span> : <span className="tag">还没读</span>}
                </div>
              </li>
            ))}
          </ul>
          {search.total === 0 && <div className="empty">没有找到匹配的书</div>}
        </>
      )}

      {!search && loading && <div className="empty">加载中…</div>}

      {/* 书列表 */}
      {!search && data && (
        <>
          {dueBooks.length > 0 && (filter === "all" || filter === "due") && (
            <section className="vault-block" style={{ marginBottom: 14 }}>
              <h2 className="sec-title">该复习了（{dueBooks.length}）</h2>
              <ul className="book-grid">
                {dueBooks.map((b) => (
                  <li
                    key={b.bookId}
                    className="book-card due"
                    onClick={() => onOpenItem?.(b.itemId)}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") onOpenItem?.(b.itemId);
                    }}
                  >
                    <BookCover title={b.title} level={b.level} itemId={b.itemId} />
                    <div className="book-title">{b.title}</div>
                    <div className="book-meta">
                      <span className="tag warm">逾期 {b.dueDays} 天</span>
                      <button
                        className="link-btn"
                        onClick={(e) => {
                          e.stopPropagation();
                          void markMastered(b.bookId);
                        }}
                      >
                        已掌握
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          )}

          <ul className="book-grid">
            {filteredBooks.map((b) => (
              <li
                key={b.bookId}
                className={"book-card" + (b.finished ? " read" : "")}
                onClick={() => onOpenItem?.(b.itemId)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") onOpenItem?.(b.itemId);
                }}
              >
                <BookCover title={b.title} level={b.level} itemId={b.itemId} />
                <div className="book-title">{b.title}</div>
                <div className="book-meta">
                  {b.finished ? (
                    <span className="tag ok">已读 {b.readCount} 遍</span>
                  ) : (
                    <span className="tag">还没读</span>
                  )}
                  {b.mastered ? (
                    <span className="tag lv">已掌握</span>
                  ) : b.finished ? (
                    <button
                      className="link-btn"
                      onClick={(e) => {
                        e.stopPropagation();
                        void markMastered(b.bookId);
                      }}
                    >
                      标记已掌握
                    </button>
                  ) : null}
                  {b.dueDays !== null && <span className="due-text">逾期 {b.dueDays} 天</span>}
                </div>
              </li>
            ))}
          </ul>
        </>
      )}

      {!search && data && data.books.length === 0 && <div className="empty">这个级别下还没有书</div>}
      {!search && data && data.books.length > 0 && filteredBooks.length === 0 && (
        <div className="empty">
          {filter === "unread"
            ? "这一级都读过了 🎉"
            : filter === "read"
            ? "这一级还没读过书"
            : filter === "due"
            ? "今天没有该复习的书"
            : "还没有已掌握的书"}
        </div>
      )}

      <p className="saved-hint" style={{ marginTop: 18 }}>
        读完会自动记录遍数和下次复习时间。读满 3 遍算掌握。
      </p>
    </>
  );
}
