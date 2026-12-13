import { useEffect, useState } from "react";
import { api, mediaUrl, setPassword, getPassword } from "./api.ts";
import type { AssetRow, ItemDetail, ItemRow } from "./api.ts";

function Player({ asset }: { asset: AssetRow }) {
  const src = mediaUrl(asset.id);

  if (asset.mime.startsWith("video/")) {
    return <video src={src} controls preload="metadata" style={{ width: "100%", maxHeight: "60vh", background: "#000" }} />;
  }
  if (asset.mime.startsWith("audio/")) {
    return <audio src={src} controls preload="metadata" style={{ width: "100%" }} />;
  }
  if (asset.mime === "application/pdf") {
    return <iframe src={src} title={asset.rel_path} style={{ width: "100%", height: "70vh", border: "1px solid #ddd" }} />;
  }
  return (
    <a href={src} target="_blank" rel="noreferrer">
      打开文件（{asset.mime}）
    </a>
  );
}

export default function App() {
  const [items, setItems] = useState<ItemRow[]>([]);
  const [detail, setDetail] = useState<ItemDetail | null>(null);
  const [activeAsset, setActiveAsset] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pw, setPw] = useState(getPassword());

  useEffect(() => {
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
    } catch (e) {
      setError((e as Error).message);
    }
  }

  const current = detail?.assets.find((a) => a.id === activeAsset) ?? null;

  return (
    <div style={{ fontFamily: "system-ui, -apple-system, 'Segoe UI', 'Microsoft YaHei', sans-serif", maxWidth: 1080, margin: "0 auto", padding: 24 }}>
      <header style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", borderBottom: "1px solid #eee", paddingBottom: 12 }}>
        <h1 style={{ fontSize: 20, margin: 0 }}>英语学习中心 v2</h1>
        <span style={{ fontSize: 12, color: "#888" }}>
          {items.length} 个条目
          {error ? " · 连接失败" : ""}
        </span>
      </header>

      {error && (
        <div style={{ background: "#fdecea", border: "1px solid #f5c6c2", borderRadius: 8, padding: 12, margin: "16px 0", fontSize: 13 }}>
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

      <div style={{ display: "grid", gridTemplateColumns: "260px 1fr", gap: 20, marginTop: 20 }}>
        <aside style={{ borderRight: "1px solid #eee", paddingRight: 12 }}>
          {items.length === 0 && <p style={{ fontSize: 13, color: "#888" }}>还没有条目。先跑一次扫描上架。</p>}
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
              {current ? <Player asset={current} /> : <p style={{ fontSize: 13, color: "#888" }}>这个条目还没有可用文件。</p>}
            </>
          )}
        </main>
      </div>
    </div>
  );
}
