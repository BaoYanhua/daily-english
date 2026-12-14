import { useEffect, useMemo, useState } from "react";
import { api } from "../api.ts";
import type { MediaCollection, MediaItem } from "../api.ts";
import { normalizeMediaTitle } from "../../shared/mediaTitle.ts";

function bytes(n: number): string {
  if (n >= 1024 ** 3) return (n / 1024 ** 3).toFixed(1) + "GB";
  if (n >= 1024 ** 2) return (n / 1024 ** 2).toFixed(0) + "MB";
  return Math.max(1, Math.round(n / 1024)) + "KB";
}

function mediaUrl(id: string): string {
  return "/resources/" + encodeURIComponent(id) + "/file";
}

/** 版本标签：双语讲解 / 绘本有声剧 / 磨耳朵 / 正课 */
const VARIANT_TAGS: Array<{ key: string; label: string; cls: string }> = [
  { key: "双语讲解", label: "双语讲解", cls: "dual" },
  { key: "绘本有声剧", label: "纯英文", cls: "pure" },
  { key: "磨耳朵", label: "磨耳朵", cls: "pure" },
  { key: "正课", label: "正课", cls: "dual" },
];


function variantOf(name: string): { label: string; cls: string } | null {
  for (const v of VARIANT_TAGS) {
    if (name.includes(v.key)) return { label: v.label, cls: v.cls };
  }
  return null;
}

interface MediaGroup {
  key: string;
  title: string;
  variants: MediaItem[];
  finished: number;
}

function groupItems(items: MediaItem[]): MediaGroup[] {
  const map = new Map<string, MediaGroup>();
  for (const it of items) {
    const title = normalizeMediaTitle(it.name);
    const key = title.toLowerCase();
    const g = map.get(key) ?? { key, title, variants: [], finished: 0 };
    g.variants.push(it);
    if (it.finished) g.finished++;
    map.set(key, g);
  }
  return [...map.values()].sort((a, b) => a.title.localeCompare(b.title, undefined, { numeric: true }));
}

export default function MediaView({ kind }: { kind: "video" | "audio" }) {
  const [collections, setCollections] = useState<MediaCollection[] | null>(null);
  const [collection, setCollection] = useState<string | null>(null);
  const [group, setGroup] = useState<string | null>(null);
  const [items, setItems] = useState<MediaItem[]>([]);
  const [total, setTotal] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [playing, setPlaying] = useState<MediaItem | null>(null);

  useEffect(() => {
    setCollections(null);
    setCollection(null);
    setGroup(null);
    api
      .mediaCollections(kind)
      .then((r) => {
        setCollections(r.collections);
        if (r.collections[0]) setCollection(r.collections[0].id);
      })
      .catch((e: Error) => setError(e.message));
  }, [kind]);

  useEffect(() => {
    if (!collection) return;
    let alive = true;
    api
      .mediaItems(kind, collection, group)
      .then((r) => {
        if (!alive) return;
        setItems(r.items);
        setTotal(r.total);
      })
      .catch((e: Error) => alive && setError(e.message));
    return () => {
      alive = false;
    };
  }, [kind, collection, group]);

  const active = useMemo(() => collections?.find((c) => c.id === collection) ?? null, [collections, collection]);
  const groups = useMemo(() => groupItems(items), [items]);

  async function markWatched(item: MediaItem, finished = true) {
    try {
      await api.markMedia(item.resourceId, finished);
      setItems((prev) =>
        prev.map((x) =>
          x.resourceId === item.resourceId
            ? { ...x, finished: finished ? 1 : 0, playCount: x.playCount + (finished ? 1 : 0) }
            : x
        )
      );
      if (active) {
        setCollections((prev) =>
          (prev ?? []).map((c) =>
            c.id === active.id ? { ...c, finished: Math.max(0, c.finished + (finished ? 1 : -1)) } : c
          )
        );
      }
      if (finished && playing?.resourceId === item.resourceId) {
        const next = nextVariant(item);
        if (next) window.setTimeout(() => setPlaying(next), 1200);
      }
    } catch (e) {
      setError((e as Error).message);
    }
  }

  /** 同一个条目里的下一个版本（双语讲解→纯英文） */
  function nextVariant(cur: MediaItem): MediaItem | null {
    const g = groups.find((x) => x.variants.some((v) => v.resourceId === cur.resourceId));
    if (!g) return null;
    const i = g.variants.findIndex((v) => v.resourceId === cur.resourceId);
    return i >= 0 && i + 1 < g.variants.length ? g.variants[i + 1] : null;
  }

  if (error) return <div className="banner error">{error}</div>;
  if (!collections) return <div className="empty">加载中…</div>;

  const label = kind === "video" ? "动画" : "音频";
  const totalFiles = collections.reduce((n, c) => n + c.count, 0);
  const totalFinished = collections.reduce((n, c) => n + c.finished, 0);

  return (
    <>
      <div className="topbar">
        <h1>{label}</h1>
        <span className="spacer" />
        <span className="pill">
          <b>{totalFiles}</b> 个
        </span>
        <span className="pill">
          已{kind === "video" ? "看" : "听"} <b>{totalFinished}</b>
        </span>
      </div>

      {/* 体系切换 */}
      <div className="nav" style={{ marginBottom: 12 }}>
        {collections.map((c) => {
          const p = c.count > 0 ? Math.round((c.finished / c.count) * 100) : 0;
          return (
            <button
              key={c.id}
              className={collection === c.id ? "on" : ""}
              onClick={() => {
                setCollection(c.id);
                setGroup(null);
              }}
            >
              {c.name}
              <span className="chip-sub">
                {c.finished}/{c.count}
              </span>
              {p > 0 && (
                <span className="mini-progress">
                  <i style={{ width: p + "%" }} />
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* 分组（主题 / 阶 / 字幕版本） */}
      {active && active.groups.length > 1 && (
        <div className="tag-row" style={{ marginBottom: 10 }}>
          <button className={"chip" + (group === null ? " on" : "")} onClick={() => setGroup(null)}>
            全部
          </button>
          {active.groups.map((g) => (
            <button key={g.id} className={"chip" + (group === g.id ? " on" : "")} onClick={() => setGroup(g.id)}>
              {g.name} <span className="chip-sub">{g.finished}/{g.count}</span>
            </button>
          ))}
        </div>
      )}

      <p className="saved-hint" style={{ marginTop: -4 }}>
        共 {groups.length} 部（{total} 个文件）。同一部的双语版和纯英文版合在一张卡片里。
      </p>

      <ul className="media-grid">
        {groups.map((g) => {
          const allWatched = g.finished >= g.variants.length;
          const firstUnwatched = g.variants.find((v) => !v.finished) ?? g.variants[0];
          return (
            <li key={g.key} className={"media-card" + (allWatched ? " watched" : "")}>
              <button className="media-cover" onClick={() => setPlaying(firstUnwatched)}>
                <span className="media-play">{kind === "video" ? "▶" : "🎧"}</span>
              </button>
              <div className="media-title">{g.title}</div>
              <div className="media-tags">
                {g.variants.map((v) => {
                  const tag = variantOf(v.name);
                  return (
                    <button
                      key={v.resourceId}
                      className={"tag variant " + (tag?.cls ?? "") + (v.finished ? " done" : "")}
                      onClick={() => setPlaying(v)}
                      title={v.name}
                    >
                      {tag?.label ?? "播放"}
                      {v.finished ? " ✓" : ""}
                    </button>
                  );
                })}
              </div>
              <div className="media-foot">
                {allWatched ? (
                  <span className="tag ok">已全部{kind === "video" ? "看" : "听"}</span>
                ) : (
                  <span className="saved-hint">
                    {g.finished}/{g.variants.length} 已{kind === "video" ? "看" : "听"}
                  </span>
                )}
              </div>
            </li>
          );
        })}
      </ul>

      {groups.length === 0 && <div className="empty">这个分类下没有内容</div>}

      {/* 播放器 */}
      {playing && (
        <div className="player-mask" onClick={() => setPlaying(null)}>
          <div className="player-box" onClick={(e) => e.stopPropagation()}>
            <div className="player-head">
              <b>{normalizeMediaTitle(playing.name)}</b>
              <span className="saved-hint">{variantOf(playing.name)?.label ?? ""}</span>
              <button className="btn ghost" onClick={() => setPlaying(null)}>
                关闭
              </button>
            </div>
            {kind === "video" ? (
              <video
                className="player-media"
                src={mediaUrl(playing.resourceId)}
                controls
                autoPlay
                onEnded={() => void markWatched(playing)}
              />
            ) : (
              <audio
                className="player-audio"
                src={mediaUrl(playing.resourceId)}
                controls
                autoPlay
                onEnded={() => void markWatched(playing)}
              />
            )}
            <div className="player-foot">
              <span className="saved-hint">播放完自动标记为已{kind === "video" ? "看" : "听"}</span>
              <span className="spacer" />
              {nextVariant(playing) && (
                <button
                  className="btn small"
                  onClick={() => {
                    const nx = nextVariant(playing);
                    if (nx) setPlaying(nx);
                  }}
                >
                  下一个版本 →
                </button>
              )}
              <button
                className="btn primary small"
                onClick={() => void markWatched(playing, playing.finished === 0)}
              >
                {playing.finished ? "取消已" : "标记已"}
                {kind === "video" ? "看" : "听"}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
