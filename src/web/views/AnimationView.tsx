import { useEffect, useMemo, useState } from "react";
import { api } from "../api.ts";
import type { AnimEpisode, AnimSeriesDetail, AnimSeriesInfo, AnimTierInfo } from "../api.ts";

/**
 * 动画（2026-12-18 重做）
 *
 * 三级：难度档 → 部 → 集
 *   - 5 个档：01 零基础 / 02 幼小衔接 / 03 进阶理解 / 04 专业拓展 / 儿歌·低幼
 *   - 点开一部动画 → 版本 chips（默认「英语原声 · 英文字幕」；中文/其它语言版收在「更多版本」里）
 *   - littlefox 再按 L1…L9 筛
 *   - 支持 deep link：initialSeries = "littlefox:L1"
 */

const EP_PAGE = 60;

function mediaUrl(id: string): string {
  return "/resources/" + encodeURIComponent(id) + "/file";
}

function bytes(n: number): string {
  if (n >= 1024 ** 3) return (n / 1024 ** 3).toFixed(1) + "GB";
  if (n >= 1024 ** 2) return (n / 1024 ** 2).toFixed(0) + "MB";
  return Math.max(1, Math.round(n / 1024)) + "KB";
}

function lvNum(l: string): number {
  return Number(l.replace(/\D/g, "")) || 0;
}

export default function AnimationView({
  initialSeries,
  onOpenItem,
}: {
  initialSeries?: string;
  onOpenItem?: (itemId: string) => void;
}) {
  const [tiers, setTiers] = useState<AnimTierInfo[] | null>(null);
  const [tier, setTier] = useState("01");
  const [seriesList, setSeriesList] = useState<AnimSeriesInfo[] | null>(null);
  const [series, setSeries] = useState<string | null>(null);
  const [detail, setDetail] = useState<AnimSeriesDetail | null>(null);
  const [showHidden, setShowHidden] = useState(false);
  const [levelFilter, setLevelFilter] = useState("all");
  const [epFilter, setEpFilter] = useState<"all" | "unseen" | "seen">("all");
  const [seriesFilter, setSeriesFilter] = useState<"all" | "new" | "seen">("all");
  const [limit, setLimit] = useState(EP_PAGE);
  const [playing, setPlaying] = useState<AnimEpisode | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loadingSeries, setLoadingSeries] = useState(false);

  useEffect(() => {
    api
      .animTiers()
      .then((r) => setTiers(r.tiers))
      .catch((e: Error) => setError(e.message));
  }, []);

  useEffect(() => {
    let alive = true;
    setSeriesList(null);
    api
      .animSeries(tier)
      .then((r) => alive && setSeriesList(r.series))
      .catch((e: Error) => alive && setError(e.message));
    return () => {
      alive = false;
    };
  }, [tier]);

  // deep link：学习路线点「littlefox L1」进来
  useEffect(() => {
    if (!initialSeries) return;
    const [sid, lv] = initialSeries.split(":");
    setSeries(sid);
    setDetail(null);
    setShowHidden(false);
    setLevelFilter(lv || "all");
    setEpFilter("all");
    setLimit(EP_PAGE);
    setLoadingSeries(true);
    api
      .animEpisodes(sid)
      .then((d) => {
        setDetail(d);
        setTier(d.tier);
      })
      .catch((e: Error) => setError(e.message))
      .finally(() => setLoadingSeries(false));
  }, [initialSeries]);

  function openSeries(s: AnimSeriesInfo) {
    setSeries(s.series);
    setDetail(null);
    setShowHidden(false);
    setLevelFilter("all");
    setEpFilter("all");
    setLimit(EP_PAGE);
    setLoadingSeries(true);
    api
      .animEpisodes(s.series)
      .then((d) => setDetail(d))
      .catch((e: Error) => setError(e.message))
      .finally(() => setLoadingSeries(false));
  }

  function pickVariant(v: string) {
    if (!series) return;
    api
      .animEpisodes(series, v)
      .then((d) => setDetail(d))
      .catch((e: Error) => setError(e.message));
  }

  async function markWatched(ep: AnimEpisode) {
    try {
      await api.markMedia(ep.resourceId, true);
      setDetail((prev) =>
        prev
          ? {
              ...prev,
              episodes: prev.episodes.map((x) =>
                x.resourceId === ep.resourceId ? { ...x, finished: 1, playCount: x.playCount + 1 } : x
              ),
            }
          : prev
      );
      setPlaying((p) => (p && p.resourceId === ep.resourceId ? { ...p, finished: 1 } : p));
    } catch (e) {
      setError((e as Error).message);
    }
  }

  const activeTier = useMemo(() => tiers?.find((t) => t.id === tier) ?? null, [tiers, tier]);
  const visibleVariants = useMemo(() => {
    if (!detail) return [];
    return showHidden ? detail.variants : detail.variants.filter((v) => !v.hidden);
  }, [detail, showHidden]);
  const hiddenVariants = useMemo(() => (detail ? detail.variants.filter((v) => v.hidden) : []), [detail]);
  const levels = useMemo(() => {
    const s = new Set<string>();
    for (const e of detail?.episodes ?? []) if (e.level) s.add(e.level);
    return [...s].sort((a, b) => lvNum(a) - lvNum(b));
  }, [detail]);
  const episodes = useMemo(() => {
    const all = detail?.episodes ?? [];
    return levelFilter === "all" ? all : all.filter((e) => e.level === levelFilter);
  }, [detail, levelFilter]);
  const shownEpisodes = useMemo(() => {
    if (epFilter === "all") return episodes;
    return epFilter === "seen" ? episodes.filter((e) => e.finished) : episodes.filter((e) => !e.finished);
  }, [episodes, epFilter]);
  const finishedCount = useMemo(() => episodes.filter((e) => e.finished).length, [episodes]);
  const filteredSeries = useMemo(() => {
    const all = seriesList ?? [];
    if (seriesFilter === "new") return all.filter((s) => s.finished === 0);
    if (seriesFilter === "seen") return all.filter((s) => s.finished > 0);
    return all;
  }, [seriesList, seriesFilter]);

  function nextEpisode(): AnimEpisode | null {
    if (!playing) return null;
    const i = shownEpisodes.findIndex((x) => x.resourceId === playing.resourceId);
    return i >= 0 && i + 1 < shownEpisodes.length ? shownEpisodes[i + 1] : null;
  }

  if (error) return <div className="banner error">{error}</div>;
  if (!tiers) return <div className="empty">加载中…</div>;

  return (
    <>
      <div className="topbar">
        <h1>动画</h1>
        <span className="spacer" />
        <span className="pill">
          <b>{tiers.reduce((n, t) => n + t.episodeCount, 0)}</b> 集
        </span>
        <span className="pill">{tiers.reduce((n, t) => n + t.seriesCount, 0)} 部</span>
      </div>

      {/* 5 个难度档 */}
      <div className="anim-tiers">
        {tiers.map((t) => (
          <button
            key={t.id}
            className={"anim-tier" + (tier === t.id ? " on" : "")}
            onClick={() => {
              setTier(t.id);
              setSeries(null);
              setDetail(null);
              setLevelFilter("all");
              setSeriesFilter("all");
            }}
          >
            <b>{t.name}</b>
            <span>{t.desc}</span>
            <span className="chip-sub">
              {t.seriesCount} 部 · {t.episodeCount} 集
            </span>
          </button>
        ))}
      </div>

      {/* -------- 一部动画的集列表 -------- */}
      {series && (loadingSeries || detail) ? (
        <div className="anim-detail">
          <div className="anim-crumb">
            <button
              className="btn small"
              onClick={() => {
                setSeries(null);
                setDetail(null);
              }}
            >
              ← {activeTier?.name ?? "返回"}
            </button>
            <h2>{detail?.name ?? "…"}</h2>
            {detail && <span className="pill">{detail.tierName}</span>}
            {detail && (
              <span className="saved-hint">
                共 {episodes.length} 集 · 已看 {finishedCount}
              </span>
            )}
          </div>

          {!detail ? (
            <div className="empty">加载中…</div>
          ) : (
            <>
              <div className="anim-variants">
                {visibleVariants.map((v) => (
                  <button
                    key={v.id}
                    className={"chip" + (detail.variant === v.id ? " on" : "")}
                    onClick={() => pickVariant(v.id)}
                    title={v.label}
                  >
                    {v.label} <span className="chip-sub">{v.count}</span>
                  </button>
                ))}
                {hiddenVariants.length > 0 && (
                  <button className="chip ghost" onClick={() => setShowHidden((x) => !x)}>
                    {showHidden ? "收起中文版" : "更多版本（含中文）"}
                  </button>
                )}
              </div>

              {levels.length > 1 && (
                <div className="anim-variants">
                  <span className="saved-hint">级别：</span>
                  <button
                    className={"chip" + (levelFilter === "all" ? " on" : "")}
                    onClick={() => {
                      setLevelFilter("all");
                      setLimit(EP_PAGE);
                    }}
                  >
                    全部
                  </button>
                  {levels.map((l) => (
                    <button
                      key={l}
                      className={"chip" + (levelFilter === l ? " on" : "")}
                      onClick={() => {
                        setLevelFilter(l);
                        setLimit(EP_PAGE);
                      }}
                    >
                      {l}
                    </button>
                  ))}
                </div>
              )}

              <div className="anim-variants">
                <span className="saved-hint">看没看过：</span>
                {(
                  [
                    ["all", "全部", episodes.length],
                    ["unseen", "没看", episodes.length - finishedCount],
                    ["seen", "已看", finishedCount],
                  ] as const
                ).map(([id, label, n]) => (
                  <button
                    key={id}
                    className={"chip" + (epFilter === id ? " on" : "")}
                    onClick={() => {
                      setEpFilter(id);
                      setLimit(EP_PAGE);
                    }}
                  >
                    {label} <span className="chip-sub">{n}</span>
                  </button>
                ))}
              </div>

              <p className="saved-hint" style={{ marginTop: -4 }}>
                {detail.variant === "en-sub"
                  ? "默认选「英语原声 + 英文字幕」。中文配音版收在「更多版本」里，平时不主推。"
                  : detail.variant === "bilingual"
                  ? "这一部没有英文字幕版，默认用「中英双语字幕」。"
                  : detail.variant === "no-sub"
                  ? "这一部只有无字幕 / 其它版本。"
                  : "这一部没有标注字幕版本。"}
              </p>

              <ul className="anim-ep-list">
                {shownEpisodes.slice(0, limit).map((ep, i) => (
                  <li key={ep.resourceId}>
                    <button
                      className={"anim-ep" + (ep.finished ? " done" : "")}
                      onClick={() => setPlaying(ep)}
                      title={ep.relPath}
                    >
                      <span className="anim-ep-no">{ep.finished ? "✓" : i + 1}</span>
                      <img
                        className="anim-ep-thumb"
                        src={"/api/thumb/" + ep.resourceId}
                        alt=""
                        loading="lazy"
                        onError={(e) => {
                          e.currentTarget.style.visibility = "hidden";
                        }}
                      />
                      <span className="anim-ep-name">{ep.name}</span>
                      <span className="anim-ep-size">{bytes(ep.size)}</span>
                    </button>
                    {ep.bookItemId && (
                      <button
                        className="anim-ep-book"
                        title="看这一集的绘本"
                        aria-label="看这一集的绘本"
                        onClick={() => onOpenItem?.(ep.bookItemId as string)}
                      >
                        📖
                      </button>
                    )}
                  </li>
                ))}
              </ul>
              {shownEpisodes.length > limit && (
                <div style={{ textAlign: "center", margin: "12px 0" }}>
                  <button className="btn" onClick={() => setLimit((n) => n + EP_PAGE)}>
                    显示更多（还有 {shownEpisodes.length - limit} 集）
                  </button>
                </div>
              )}
              {shownEpisodes.length === 0 && (
                <div className="empty">
                  {episodes.length === 0 ? "这个版本没有视频" : epFilter === "seen" ? "还没看过这一部的任何一集" : "都看完了 🎉"}
                </div>
              )}
            </>
          )}
        </div>
      ) : (
        <>
          {/* -------- 这个档下的各部动画 -------- */}
          {activeTier && (
            <p className="saved-hint" style={{ marginTop: 0 }}>
              {activeTier.name}：{activeTier.desc} · {activeTier.seriesCount} 部 · {activeTier.sizeGB} GB
            </p>
          )}
          {!seriesList ? (
            <div className="empty">加载中…</div>
          ) : (
            <>
              <div className="anim-variants">
                {(
                  [
                    ["all", "全部", seriesList.length],
                    ["new", "还没看", seriesList.filter((s) => s.finished === 0).length],
                    ["seen", "看过", seriesList.filter((s) => s.finished > 0).length],
                  ] as const
                ).map(([id, label, n]) => (
                  <button
                    key={id}
                    className={"chip" + (seriesFilter === id ? " on" : "")}
                    onClick={() => setSeriesFilter(id)}
                  >
                    {label} <span className="chip-sub">{n}</span>
                  </button>
                ))}
              </div>
              {filteredSeries.length === 0 ? (
                <div className="empty">{seriesFilter === "seen" ? "这一档还没看过任何一部" : "这一档都看过了 🎉"}</div>
              ) : (
            <div className="anim-series-grid">
              {filteredSeries.map((s) => (
                <button key={s.series} className="anim-series-card" onClick={() => openSeries(s)}>
                  {s.coverId && (
                    <img
                      className="anim-series-thumb"
                      src={"/api/thumb/" + s.coverId}
                      alt=""
                      loading="lazy"
                      onError={(e) => {
                        e.currentTarget.style.display = "none";
                      }}
                    />
                  )}
                  <div className="anim-series-name">{s.name}</div>
                  <div className="anim-series-meta">
                    {s.episodeCount} 集
                    {s.finished > 0 && <> · 已看 {s.finished}</>}
                    {s.audioCount > 0 && <> · 音频 {s.audioCount}</>}
                    {s.docCount > 0 && <> · 绘本/文档 {s.docCount}</>} · {s.sizeGB} GB
                  </div>
                  <div className="anim-series-tags">
                    {s.variants
                      .filter((v) => !v.hidden)
                      .slice(0, 3)
                      .map((v) => (
                        <span key={v.id} className="tag">
                          {v.label.replace("英语原声 · ", "")} {v.count}
                        </span>
                      ))}
                  </div>
                </button>
              ))}
            </div>
              )}
            </>
          )}
        </>
      )}

      {/* 播放器 */}
      {playing && (
        <div className="player-mask" onClick={() => setPlaying(null)}>
          <div className="player-box" onClick={(e) => e.stopPropagation()}>
            <div className="player-head">
              <b>{playing.name}</b>
              <span className="saved-hint">{playing.group}</span>
              <button className="btn ghost" onClick={() => setPlaying(null)}>
                关闭
              </button>
            </div>
            <video
              key={playing.resourceId}
              className="player-media"
              src={mediaUrl(playing.resourceId)}
              controls
              autoPlay
              onEnded={() => void markWatched(playing)}
            />
            <div className="player-foot">
              <span className="saved-hint">播放完自动标记为已看</span>
              <span className="spacer" />
              {nextEpisode() && (
                <button
                  className="btn small"
                  onClick={() => {
                    const nx = nextEpisode();
                    if (nx) setPlaying(nx);
                  }}
                >
                  下一集 →
                </button>
              )}
              <button className="btn primary small" onClick={() => void markWatched(playing)}>
                {playing.finished ? "已看 ✓" : "标记已看"}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
