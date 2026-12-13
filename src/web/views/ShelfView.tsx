import { useEffect, useState } from "react";
import { api } from "../api.ts";
import type { ShelfItem, ShelfPayload } from "../api.ts";

interface Props {
  onOpenItem: (itemId: string) => void;
  onBack: () => void;
}

function ItemChip({ it, onOpen }: { it: ShelfItem; onOpen: () => void }) {
  const mastered = it.play_count >= 3;
  return (
    <button className={"shelf-item" + (it.finished ? " done" : "")} onClick={onOpen}>
      <span className="t">{it.title}</span>
      <span className="m">
        {it.finished ? (mastered ? "已掌握" : "已读 · " + it.play_count + " 遍") : "未读"}
        {it.dueDays !== null ? " · 该复习" : ""}
      </span>
    </button>
  );
}

export default function ShelfView({ onOpenItem, onBack }: Props) {
  const [shelf, setShelf] = useState<ShelfPayload | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api
      .shelf()
      .then(setShelf)
      .catch((e: Error) => setError(e.message));
  }, []);

  if (error) {
    return (
      <>
        <button className="btn ghost" onClick={onBack}>
          ← 返回今日
        </button>
        <div className="banner error">{error}</div>
      </>
    );
  }

  if (!shelf) return <div className="empty">加载中…</div>;

  return (
    <>
      <div className="topbar">
        <button className="btn ghost" onClick={onBack}>
          ← 返回今日
        </button>
        <h1>书架</h1>
        <span className="spacer" />
        <span className="pill">
          共 <b>{shelf.totals.items}</b> 本
        </span>
        <span className="pill">
          已读 <b>{shelf.totals.finished}</b>
        </span>
        <span className="pill stars">
          掌握 <b>{shelf.totals.mastered}</b>
        </span>
      </div>

      {shelf.current && (
        <div className="hero">
          <div className="progress">
            <div className="label">
              当前级别 {shelf.current.label} · 已读 {shelf.current.finished} / {shelf.current.total}
            </div>
            <div className="bar">
              <i
                style={{
                  width:
                    (shelf.current.total
                      ? Math.round((shelf.current.finished / shelf.current.total) * 100)
                      : 0) + "%",
                }}
              />
            </div>
          </div>
        </div>
      )}

      {shelf.review.length > 0 && (
        <>
          <h2 className="sec-title">该复习了（{shelf.review.length}）</h2>
          <p className="saved-hint" style={{ marginTop: -6 }}>
            读过但还没掌握的书，隔几天再读一遍记得最牢。
          </p>
          <div className="browse-list" style={{ marginBottom: 22 }}>
            {shelf.review.map((it) => (
              <ItemChip key={it.id} it={it} onOpen={() => onOpenItem(it.id)} />
            ))}
          </div>
        </>
      )}

      {shelf.groups.length === 0 && (
        <div className="empty">
          书架还是空的。
          <br />
          把文件放进 <code>media/</code> 后运行 <code>node scripts/scan.ts --dir media --commit</code>
        </div>
      )}

      {shelf.groups.map((g) => (
        <section key={g.label} style={{ marginBottom: 22 }}>
          <h2 className="sec-title">
            {g.label}
            <span className="saved-hint" style={{ marginLeft: 10, fontWeight: 400 }}>
              {g.finished} / {g.total} 已读
            </span>
          </h2>
          <div className="browse-list">
            {g.items.map((it) => (
              <ItemChip key={it.id} it={it} onOpen={() => onOpenItem(it.id)} />
            ))}
          </div>
        </section>
      ))}
    </>
  );
}
