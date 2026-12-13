import { useEffect, useMemo, useState } from "react";
import { api } from "../api.ts";
import type { ItemRow } from "../api.ts";

interface Props {
  onOpenItem: (itemId: string) => void;
  onBack: () => void;
}

export default function BrowseView({ onOpenItem, onBack }: Props) {
  const [items, setItems] = useState<ItemRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [kind, setKind] = useState<string>("all");

  useEffect(() => {
    api
      .items("?limit=500")
      .then((rows) => setItems(rows))
      .catch((e: Error) => setError(e.message));
  }, []);

  const kinds = useMemo(() => {
    const s = new Set<string>();
    for (const i of items ?? []) s.add(i.kind);
    return ["all", ...s];
  }, [items]);

  const shown = useMemo(() => {
    const kw = q.trim().toLowerCase();
    return (items ?? []).filter((i) => {
      if (kind !== "all" && i.kind !== kind) return false;
      if (!kw) return true;
      return i.title.toLowerCase().includes(kw) || (i.level ?? "").toLowerCase().includes(kw);
    });
  }, [items, q, kind]);

  return (
    <>
      <div className="topbar">
        <button className="btn ghost" onClick={onBack}>
          ← 返回今日
        </button>
        <h1>全部素材</h1>
        <span className="spacer" />
        <span className="pill">
          共 <b>{items?.length ?? 0}</b> 个
        </span>
      </div>

      {error && <div className="banner error">{error}</div>}

      <input
        className="search"
        placeholder="搜索书名或级别，例如 Big Cat / RAZ B"
        value={q}
        onChange={(e) => setQ(e.target.value)}
      />

      <div className="row" style={{ marginBottom: 14 }}>
        {kinds.map((k) => (
          <button
            key={k}
            className={"chip" + (kind === k ? " on" : "")}
            onClick={() => setKind(k)}
          >
            {k === "all" ? "全部" : k === "book" ? "书" : k === "video" ? "视频" : k === "audio" ? "音频" : k}
          </button>
        ))}
      </div>

      {items === null && !error && <div className="empty">加载中…</div>}

      {items && shown.length === 0 && (
        <div className="empty">
          没有匹配的素材。
          <br />
          如果素材库是空的，把文件放进 <code>media/</code> 后运行 <code>node scripts/scan.ts --dir media --commit</code>
        </div>
      )}

      <div className="browse-list">
        {shown.map((i) => (
          <button key={i.id} className="browse-item" onClick={() => onOpenItem(i.id)}>
            <span className="t">{i.title}</span>
            <span className="m">
              {i.level ?? "未分级"} · {i.asset_count} 个文件
            </span>
          </button>
        ))}
      </div>
    </>
  );
}
