import { useEffect, useRef, useState } from "react";
import type { SyntheticEvent } from "react";
import { api, mediaUrl, setPassword, getPassword } from "./api.ts";
import type { AssetRow, ItemDetail, ItemRow } from "./api.ts";

const REPORT_INTERVAL_MS = 5000;

function fmtTime(s: number): string {
  const sec = Math.max(0, Math.floor(s));
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const r = sec % 60;
  const mm = h > 0 ? String(m).padStart(2, "0") : String(m);
  return (h > 0 ? h + ":" : "") + mm + ":" + String(r).padStart(2, "0");
}

interface PlayerProps {
  asset: AssetRow;
  startAt: number;
  onTick: (position: number, duration: number) => void;
  onFinished: (position: number, duration: number) => void;
}

function Player({ asset, startAt, onTick, onFinished }: PlayerProps) {
  const resumed = useRef(false);
  const last = useRef(0);

  useEffect(() => {
    resumed.current = false;
  }, [asset.id]);

  const sentinel = { src: mediaUrl(asset.id), controls: true, preload: "metadata" as const };

  function handleMeta(e: SyntheticEvent<HTMLMediaElement>) {
    const el = e.currentTarget;
    if (!resumed.current && startAt > 3 && Number.isFinite(el.duration)) {
      if (startAt < el.duration - 3) el.currentTime = startAt;
      resumed.current = true;
    }
  }

  function handleTime(e: SyntheticEvent<HTMLMediaElement>) {
    const el = e.currentTarget;
    const now = Date.now();
    if (now - last.current < REPORT_INTERVAL_MS) return;
    last.current = now;
    onTick(el.currentTime, el.duration || 0);
  }

  if (asset.mime.startsWith("video/")) {
    return (
      <video
        {...sentinel}
        onLoadedMetadata={handleMeta}
        onTimeUpdate={handleTime}
        onEnded={(e) => onFinished(e.currentTarget.duration || 0, e.currentTarget.duration || 0)}
        style={{ width: "100%", maxHeight: "62vh", background: "#000", borderRadius: 8 }}
      />
    );
  }

  if (asset.mime.startsWith("audio/")) {
    return (
      <audio
        {...sentinel}
        onLoadedMetadata={handleMeta}
        onTimeUpdate={handleTime}
        onEnded={(e) => onFinished(e.currentTarget.duration || 0, e.currentTarget.duration || 0)}
        style={{ width: "100%" }}
      />
    );
  }

  if (asset.mime === "application/pdf") {
    return (
      <iframe
        src={sentinel.src}
        title={asset.rel_path}
        style={{ width: "100%", height: "72vh", border: "1px solid #ddd", borderRadius: 8 }}
      />
    );
  }

  return (
    <a href={sentinel.src} target="_blank" rel="noreferrer">
      打开文件（{asset.mime}）
    </a>
  );
}

export default function App() {
  const [items, setItems] = useState<ItemRow[]>([]);
  const [detail, setDetail] = useState<ItemDetail | null>(null);
  const [activeAsset, setActiveAsset] = useState<string | null>(null);
  const [childName, setChildName] = useState<string | null>(null);
  const [savedHint, setSavedHint] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pw, setPw] = useState(getPassword());

  const counted = useRef(false);
  const childId = useRef<string | undefined>(undefined);

  useEffect(() => {
    api
      .bootstrap()
      .then((b) => setChildName(b.child.name))
      .catch(() => undefined);

    api
      .items()
      .then((rows) => {
        setItems(rows);
        setError(null);
      })
      .catch((e: Error) => setError(e.message));
  }, [pw]);

  async function open(id: string) {
    try {
      const d = await api.item(id);
      setDetail(d);
      setActiveAsset(d.assets[0]?.id ?? null);
      counted.current = false;
      childId.current = d.childId;
      setSavedHint(
        d.progress && !d.progress.finished && d.progress.position > 3
          ? "上次看到 " + fmtTime(d.progress.position)
          : d.progress?.finished
          ? "已标记读完"
          : null
      );
    } catch (e) {
      setError((e as Error).message);
    }
  }

  function report(position: number, duration: number, finished = false) {
    if (!detail) return;
    const countPlay = !counted.current;
    counted.current = true;
    const done = finished || (duration > 0 && position / duration > 0.95);

    api
      .saveProgress({
        itemId: detail.item.id,
        position,
        finished: done,
        countPlay,
        childId: childId.current,
      })
      .then(() => {
        if (done) setSavedHint("已标记读完 ✓");
        else setSavedHint("已记录到 " + fmtTime(position));
      })
      .catch(() => undefined);
  }

  const current = detail?.assets.find((a) => a.id === activeAsset) ?? null;
  const startAt = detail?.progress?.position ?? 0;

  return (
    <div
      style={{
        fontFamily: "system-ui, -apple-system, 'Segoe UI', 'Microsoft YaHei', sans-serif",
        maxWidth: 1120,
        margin: "0 auto",
        padding: 24,
        color: "#222",
      }}
    >
      <header
        style={{
          display: "flex",
          alignItems: "baseline",
          justifyContent: "space-between",
          borderBottom: "1px solid #eee",
          paddingBottom: 12,
        }}
      >
        <h1 style={{ fontSize: 20, margin: 0 }}>英语学习中心 v2{childName ? " · " + childName : ""}</h1>
        <span style={{ fontSize: 12, color: "#888" }}>
          {items.length} 个条目{savedHint ? " · " + savedHint : ""}
          {error ? " · 连接失败" : ""}
        </span>
      </header>

      {error && (
        <div
          style={{
            background: "#fdecea",
            border: "1px solid #f5c6c2",
            borderRadius: 8,
            padding: 12,
            margin: "16px 0",
            fontSize: 13,
          }}
        >
          <div style={{ marginBottom: 8 }}>{error}</div>
          <div style={{ display: "flex", gap: 8 }}>
            <input
              type="password"
              placeholder="如果设置了 APP_PASSWORD，在这里填"
              value={pw}
              onChange={(e) => setPw(e.target.value)}
              style={{ flex: 1, padding: "6px 10px" }}
            />
            <button onClick={() => setPassword(pw)}>保存</button>
          </div>
        </div>
      )}

      <div style={{ display: "grid", gridTemplateColumns: "280px 1fr", gap: 20, marginTop: 20 }}>
        <aside style={{ borderRight: "1px solid #eee", paddingRight: 12 }}>
          {items.length === 0 && (
            <p style={{ fontSize: 13, color: "#888" }}>
              还没有条目。把素材放进 media/ 后运行：
              <br />
              <code style={{ fontSize: 11 }}>node scripts/scan.ts --dir media --commit</code>
            </p>
          )}
          <ul style={{ listStyle: "none", margin: 0, padding: 0 }}>
            {items.map((it) => (
              <li key={it.id} style={{ marginBottom: 4 }}>
                <button
                  onClick={() => open(it.id)}
                  style={{
                    width: "100%",
                    textAlign: "left",
                    padding: "7px 9px",
                    borderRadius: 7,
                    border: "1px solid transparent",
                    background: detail?.item.id === it.id ? "#eef4ff" : "transparent",
                    cursor: "pointer",
                    fontSize: 13,
                  }}
                >
                  <div style={{ fontWeight: 600 }}>{it.title}</div>
                  <div style={{ fontSize: 11, color: "#888" }}>
                    {it.level ?? "—"} · {it.kind} · {it.asset_count} 个文件
                  </div>
                </button>
              </li>
            ))}
          </ul>
        </aside>

        <main>
          {!detail && <p style={{ fontSize: 13, color: "#888" }}>选左边一个条目查看。</p>}

          {detail && (
            <>
              <h2 style={{ fontSize: 17, marginTop: 0 }}>{detail.item.title}</h2>

              <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 12 }}>
                {detail.assets.map((a) => (
                  <button
                    key={a.id}
                    onClick={() => setActiveAsset(a.id)}
                    style={{
                      padding: "5px 11px",
                      borderRadius: 999,
                      border: "1px solid #ddd",
                      background: a.id === activeAsset ? "#111" : "#fff",
                      color: a.id === activeAsset ? "#fff" : "#333",
                      cursor: "pointer",
                      fontSize: 12,
                    }}
                  >
                    {a.role} · {a.rel_path.split(".").pop()}
                  </button>
                ))}
              </div>

              {current ? (
                <>
                  <Player
                    key={current.id}
                    asset={current}
                    startAt={startAt}
                    onTick={(pos, dur) => report(pos, dur)}
                    onFinished={(pos, dur) => report(pos, dur, true)}
                  />
                  {current.mime === "application/pdf" && (
                    <button
                      onClick={() => report(1, 0, true)}
                      style={{ marginTop: 10, padding: "6px 14px", cursor: "pointer" }}
                    >
                      标记为读完
                    </button>
                  )}
                </>
              ) : (
                <p style={{ fontSize: 13, color: "#888" }}>这个条目还没有可用文件。</p>
              )}
            </>
          )}
        </main>
      </div>
    </div>
  );
}
