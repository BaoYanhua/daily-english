import { useEffect, useMemo, useState } from "react";
import { api, mediaUrl } from "../api.ts";
import type { LibraryPayload, LibrarySeries, MaterialBook, MaterialsPayload } from "../api.ts";

const KIND_LABEL: Record<string, string> = {
  book: "绘本",
  practice: "练习",
  guide: "教案",
  assessment: "测评",
};

const KIND_ICON: Record<string, string> = {
  book: "📖",
  practice: "✏️",
  guide: "🧑‍🏫",
  assessment: "🎯",
};

const KIND_HINT: Record<string, string> = {
  book: "绘本正文，点开就能读",
  practice: "练习页 + 练习册",
  guide: "Lesson Plan 教案",
  assessment: "测评短文 + 跑读记录",
};

/** 系列总览：所有资源来源的卡片 */
function SeriesOverview({
  lib,
  onOpen,
}: {
  lib: LibraryPayload;
  onOpen: (id: string) => void;
}) {
  return (
    <>
      <div className="topbar">
        <h1>资料库</h1>
        <span className="spacer" />
        <span className="pill">
          <b>{lib.totals.series}</b> 个系列
        </span>
        <span className="pill">
          <b>{lib.totals.items}</b> 本
        </span>
      </div>

      <p className="saved-hint" style={{ marginTop: -4 }}>
        按系列组织。以后加入牛津树、动画、音频等资源，都会各自成为一张卡片。
      </p>

      <div className="series-grid">
        {lib.series.map((s) => (
          <button key={s.id ?? "none"} className="series-card" onClick={() => s.id && onOpen(s.id)}>
            <div className="series-head">
              <b>{s.name}</b>
              <span className="tag">{s.kind}</span>
            </div>
            <div className="series-nums">
              <span>
                <b>{s.items}</b> 本
              </span>
              <span>
                <b>{s.files}</b> 文件
              </span>
            </div>
            <div className="series-levels">
              {s.levels.map((l) => (
                <span key={l.level} className="tag lv">
                  {l.level}
                </span>
              ))}
            </div>
            <div className="series-kinds">
              {s.kinds.map((k) =>
                s.byRole && Object.keys(s.byRole).length > 0 ? (
                  <span key={k} className="series-kind">
                    {KIND_ICON[k]} {KIND_LABEL[k]}
                    {" "}
                    {k === "book"
                      ? (s.byRole.book ?? 0) + (s.byRole.book_ds ?? 0) + (s.byRole.book_alt ?? 0)
                      : k === "practice"
                      ? (s.byRole.worksheet ?? 0) + (s.byRole.workbook ?? 0)
                      : k === "guide"
                      ? s.byRole.plan ?? 0
                      : (s.byRole.passage ?? 0) + (s.byRole.record ?? 0)}
                  </span>
                ) : null
              )}
            </div>
          </button>
        ))}
      </div>

      {lib.ungrouped.files > 0 && (
        <section className="vault-block" style={{ marginTop: 18 }}>
          <h2 className="sec-title">未归类文件</h2>
          <p className="saved-hint" style={{ marginTop: -4 }}>
            只扫描进资料库、还没导入成条目的原始文件（{lib.ungrouped.files} 个）。导入器认领后会自动归到对应系列。
          </p>
          <div className="tag-row">
            {lib.ungrouped.byCat.map((c) => (
              <span key={c.cat} className="tag">
                {c.cat} {c.n}
              </span>
            ))}
          </div>
        </section>
      )}
    </>
  );
}

/** 系列详情：级别 + 材料类型 + 条目列表 */
function SeriesDetail({ series, onBack }: { series: LibrarySeries; onBack: () => void }) {
  const [level, setLevel] = useState<string>("all");
  const [kind, setKind] = useState<string>("book");
  const [data, setData] = useState<MaterialsPayload | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [open, setOpen] = useState<string | null>(null);

  const kindCounts = useMemo(() => {
    const r = series.byRole;
    return {
      book: (r.book ?? 0) + (r.book_ds ?? 0) + (r.book_alt ?? 0),
      practice: (r.worksheet ?? 0) + (r.workbook ?? 0),
      guide: r.plan ?? 0,
      assessment: (r.passage ?? 0) + (r.record ?? 0),
    } as Record<string, number>;
  }, [series]);

  useEffect(() => {
    setData(null);
    api
      .materials(kind, { series: series.id, level: level === "all" ? null : level })
      .then(setData)
      .catch((e: Error) => setError(e.message));
  }, [kind, level, series.id]);

  const shown = useMemo(() => {
    const list = data?.books ?? [];
    const kw = q.trim().toLowerCase();
    if (!kw) return list;
    return list.filter((b: MaterialBook) => b.title.toLowerCase().includes(kw));
  }, [data, q]);

  return (
    <>
      <div className="topbar">
        <button className="btn ghost" onClick={onBack}>
          ← 全部系列
        </button>
        <h1>{series.name}</h1>
        <span className="spacer" />
        <span className="pill">
          <b>{series.items}</b> 本
        </span>
        <span className="pill">
          <b>{series.files}</b> 文件
        </span>
      </div>

      {error && <div className="banner error">{error}</div>}

      {series.levels.length > 1 && (
        <div className="tag-row" style={{ marginBottom: 10 }}>
          <button className={"chip" + (level === "all" ? " on" : "")} onClick={() => setLevel("all")}>
            全部级别
          </button>
          {series.levels.map((l) => (
            <button key={l.level} className={"chip" + (level === l.level ? " on" : "")} onClick={() => setLevel(l.level)}>
              {l.level} <span className="chip-sub">{l.items}</span>
            </button>
          ))}
        </div>
      )}

      <div className="nav" style={{ marginBottom: 12 }}>
        {(["book", "practice", "guide", "assessment"] as const)
          .filter((k) => (kindCounts[k] ?? 0) > 0)
          .map((k) => (
            <button key={k} className={kind === k ? "on" : ""} onClick={() => setKind(k)}>
              {KIND_ICON[k]} {KIND_LABEL[k]}
              <span className="chip-sub">{kindCounts[k]}</span>
            </button>
          ))}
      </div>

      <p className="saved-hint" style={{ marginTop: -6 }}>
        {KIND_HINT[kind]}
      </p>

      <input
        className="search"
        placeholder="搜书名"
        value={q}
        onChange={(e) => setQ(e.target.value)}
      />

      {data && shown.length === 0 && <div className="empty">这一类下没有内容</div>}

      <ul className="res-list">
        {shown.map((b) => {
          const isOpen = open === b.itemId;
          return (
            <li key={b.itemId} style={{ flexDirection: "column", alignItems: "stretch" }}>
              <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "6px 0" }}>
                <b style={{ fontSize: 14 }}>{b.title}</b>
                {b.files.length > 1 && <span className="tag">{b.files.length} 个文件</span>}
                <span style={{ flex: 1 }} />
                <button className="btn ghost" onClick={() => setOpen(isOpen ? null : b.itemId)}>
                  {isOpen ? "收起" : "查看"}
                </button>
              </div>

              {isOpen && (
                <div style={{ paddingLeft: 4, paddingBottom: 8 }}>
                  {b.files.map((f) => (
                    <div key={f.assetId} style={{ display: "flex", alignItems: "center", gap: 10, padding: "4px 0" }}>
                      <span className="tag">{f.roleLabel}</span>
                      <span className="saved-hint" style={{ flex: 1, wordBreak: "break-all" }}>
                        {f.file}
                      </span>
                      {f.playable ? (
                        <a className="btn ghost" href={mediaUrl(f.assetId)} target="_blank" rel="noreferrer">
                          打开
                        </a>
                      ) : (
                        <span className="saved-hint">—</span>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </>
  );
}

export default function VaultView({
  seriesId,
  onOpenSeries,
  onBack,
}: {
  seriesId?: string;
  onOpenSeries: (id: string) => void;
  onBack: () => void;
}) {
  const [lib, setLib] = useState<LibraryPayload | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api
      .library()
      .then(setLib)
      .catch((e: Error) => setError(e.message));
  }, []);

  if (error) {
    return (
      <>
        <button className="btn ghost" onClick={onBack}>
          ← 返回
        </button>
        <div className="banner error">{error}</div>
      </>
    );
  }

  if (!lib) return <div className="empty">加载中…</div>;

  if (seriesId) {
    const s = lib.series.find((x) => x.id === seriesId);
    if (!s) return <div className="empty">没有这个系列</div>;
    return <SeriesDetail series={s} onBack={onBack} />;
  }

  return <SeriesOverview lib={lib} onOpen={onOpenSeries} />;
}
