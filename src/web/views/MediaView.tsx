import { useEffect, useMemo, useState } from "react";
import { api } from "../api.ts";
import type { MediaCollection, MediaItem } from "../api.ts";

function bytes(n: number): string {
  if (n >= 1024 ** 3) return (n / 1024 ** 3).toFixed(1) + "GB";
  if (n >= 1024 ** 2) return (n / 1024 ** 2).toFixed(0) + "MB";
  return Math.max(1, Math.round(n / 1024)) + "KB";
}

function mediaUrl(id: string): string {
  return "/resources/" + encodeURIComponent(id) + "/file";
}

/** 干净的显示名：去掉【】标记和多余空格；纯数字文件名显示成「第 N 集」 */
function displayName(name: string): string {
  const cleaned = name.replace(/【[^】]*】/g, "").replace(/_+/g, " ").replace(/\s+/g, " ").trim();
  if (!cleaned) return name;
  if (/^\\d+$/.test(cleaned)) return "第 " + Number(cleaned) + " 集";
  return cleaned;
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

  /** 播放器里的「下一集」：列表里的下一个 */
  function nextEpisode(): MediaItem | null {
    if (!playing) return null;
    const i = items.findIndex((x) => x.resourceId === playing.resourceId);
    return i >= 0 && i + 1 < items.length ? items[i + 1] : null;
  }

  async function toggleWatched(item: MediaItem) {
    try {
      await api.markMedia(item.resourceId, item.finished === 0);
      setItems((prev) =>
        prev.map((x) =>
          x.resourceId === item.resourceId
            ? { ...x, finished: x.finished ? 0 : 1, playCount: x.playCount + (x.finished ? 0 : 1) }
            : x
        )
      );
      // 更新体系进度
      if (active) {
        setCollections((prev) =>
          (prev ?? []).map((c) =>
            c.id === active.id
              ? { ...c, finished: c.finished + (item.finished ? -1 : 1) }
              : c
          )
        );
      }
    } catch (e) {
      setError((e as Error).message);
    }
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
              {p > 0 && <span className="mini-progress"><i style={{ width: p + "%" }} /></span>}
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
            <button
              key={g.id}
              className={"chip" + (group === g.id ? " on" : "")}
              onClick={() => setGroup(g.id)}
            >
              {displayName(g.name)} <span className="chip-sub">{g.finished}/{g.count}</span>
            </button>
          ))}
        </div>
      )}

      {active && (
        <p className="saved-hint" style={{ marginTop: -4 }}>
          {active.name}：共 {total} 个
        </p>
      )}

      <ul className="media-list">
        {items.map((it) => (
          <li key={it.resourceId} className={it.finished ? "watched" : ""}>
            <button className="play-btn" onClick={() => setPlaying(it)} title="播放">
              {kind === "video" ? "▶" : "🎧"}
            </button>
            <span className="media-name" title={it.relPath}>
              {displayName(it.name)}
            </span>
            {it.level && <span className="tag lv">{it.level}</span>}
            <span className="media-size">{bytes(it.size)}</span>
            {it.finished ? (
              <span className="tag ok">已{kind === "video" ? "看" : "听"}</span>
            ) : (
              <button className="btn ghost small" onClick={() => void toggleWatched(it)}>
                标记已{kind === "video" ? "看" : "听"}
              </button>
            )}
            {it.finished === 1 && (
              <button className="btn ghost small" onClick={() => void toggleWatched(it)}>
                取消
              </button>
            )}
          </li>
        ))}
      </ul>

      {items.length === 0 && <div className="empty">这个分类下没有内容</div>}

      {/* 播放器 */}
      {playing && (
        <div className="player-mask" onClick={() => setPlaying(null)}>
          <div className="player-box" onClick={(e) => e.stopPropagation()}>
            <div className="player-head">
              <b>{displayName(playing.name)}</b>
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
                onEnded={() => {
                  void toggleWatched(playing);
                  const nx = nextEpisode();
                  if (nx) window.setTimeout(() => setPlaying(nx), 1500);
                }}
              />
            ) : (
              <audio
                className="player-audio"
                src={mediaUrl(playing.resourceId)}
                controls
                autoPlay
                onEnded={() => {
                  void toggleWatched(playing);
                  const nx = nextEpisode();
                  if (nx) window.setTimeout(() => setPlaying(nx), 1500);
                }}
              />
            )}
            <div className="player-foot">
              <span className="saved-hint">播放完自动标记为已{kind === "video" ? "看" : "听"}</span>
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
              <button className="btn primary small" onClick={() => void toggleWatched(playing)}>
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
