import { useEffect, useMemo, useState } from "react";
import { api } from "../api.ts";
import type {
  CollectionsPayload,
  LibraryCollection,
  LibraryPayload,
  LibrarySeries,
  MaterialBook,
  MaterialsPayload,
  ResourceRow,
} from "../api.ts";

/* ---------------- 常量 ---------------- */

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

const CAT_LABEL: Record<string, string> = {
  raz: "RAZ",
  ort: "牛津树",
  heinemann: "海尼曼",
  phonics: "自然拼读",
  songs: "儿歌",
  peppa: "小猪佩奇",
  picture: "绘本",
  redrocket: "红火箭",
  bigcat: "大猫",
  scholastic: "学乐",
  chapter: "章节书",
  natgeo: "国家地理",
};

const FILE_KIND_LABEL: Record<string, string> = {
  video: "视频",
  audio: "音频",
  ebook: "电子书",
  zip: "压缩包",
  img: "图片",
  doc: "文档",
  other: "其他",
};

const FILE_KIND_ICON: Record<string, string> = {
  video: "🎬",
  audio: "🎧",
  ebook: "📕",
  zip: "🗜️",
  img: "🖼️",
  doc: "📄",
  other: "📦",
};

function catLabel(id: string): string {
  return CAT_LABEL[id] ?? id;
}

function kindLabel(id: string): string {
  return FILE_KIND_LABEL[id] ?? id;
}

function kindIcon(id: string): string {
  return FILE_KIND_ICON[id] ?? "📄";
}

function formatBytes(n: number): string {
  if (n >= 1024 ** 4) return (n / 1024 ** 4).toFixed(1) + "TB";
  if (n >= 1024 ** 3) return (n / 1024 ** 3).toFixed(1) + "GB";
  if (n >= 1024 ** 2) return (n / 1024 ** 2).toFixed(0) + "MB";
  return Math.max(1, Math.round(n / 1024)) + "KB";
}

/** 资源文件的地址 */
export function resourceUrl(id: string): string {
  return "/resources/" + encodeURIComponent(id) + "/file";
}

/* ---------------- 体系详情：级别 + 类型 + 文件列表 ---------------- */

function CollectionDetail({
  collection,
  onBack,
}: {
  collection: LibraryCollection;
  onBack: () => void;
}) {
  const [level, setLevel] = useState("all");
  const [kind, setKind] = useState("all");
  const [q, setQ] = useState("");
  const [rows, setRows] = useState<ResourceRow[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const PAGE = 200;

  const kinds = useMemo(
    () => collection.kinds.filter((k) => k.id !== "other" || collection.kinds.length === 1),
    [collection]
  );

  useEffect(() => {
    let alive = true;
    setLoading(true);
    setError(null);
    api
      .resources({
        collection: collection.id,
        clevel: level === "all" ? undefined : level,
        kind: kind === "all" ? undefined : kind,
        q: q.trim() || undefined,
        limit: PAGE,
        offset: 0,
      })
      .then((r) => {
        if (!alive) return;
        setRows(r.rows);
        setTotal(r.total);
      })
      .catch((e: Error) => alive && setError(e.message))
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, [collection.id, level, kind, q]);

  async function loadMore() {
    try {
      const r = await api.resources({
        collection: collection.id,
        clevel: level === "all" ? undefined : level,
        kind: kind === "all" ? undefined : kind,
        q: q.trim() || undefined,
        limit: PAGE,
        offset: rows.length,
      });
      setRows((prev) => [...prev, ...r.rows]);
      setTotal(r.total);
    } catch (e) {
      setError((e as Error).message);
    }
  }

  return (
    <>
      <div className="topbar">
        <button className="btn ghost" onClick={onBack}>
          ← 全部体系
        </button>
        <h1>{collection.name}</h1>
        <span className="spacer" />
        <span className="pill">{collection.category}</span>
        <span className="pill">
          <b>{collection.files}</b> 文件
        </span>
        <span className="pill">{formatBytes(collection.bytes)}</span>
      </div>

      {collection.levels.length > 1 && (
        <div className="tag-row" style={{ marginBottom: 10 }}>
          <button className={"chip" + (level === "all" ? " on" : "")} onClick={() => setLevel("all")}>
            全部级别
          </button>
          {collection.levels.map((l) => (
            <button
              key={l.level}
              className={"chip" + (level === l.level ? " on" : "")}
              onClick={() => setLevel(l.level)}
            >
              {l.level} <span className="chip-sub">{l.files}</span>
            </button>
          ))}
        </div>
      )}

      <div className="tag-row" style={{ marginBottom: 10 }}>
        <button className={"chip" + (kind === "all" ? " on" : "")} onClick={() => setKind("all")}>
          全部类型
        </button>
        {kinds.map((k) => (
          <button key={k.id} className={"chip" + (kind === k.id ? " on" : "")} onClick={() => setKind(k.id)}>
            {kindIcon(k.id)} {kindLabel(k.id)} <span className="chip-sub">{k.n}</span>
          </button>
        ))}
      </div>

      <input
        className="search"
        placeholder="搜文件名"
        value={q}
        onChange={(e) => setQ(e.target.value)}
      />

      {error && <div className="banner error">{error}</div>}

      <p className="saved-hint" style={{ marginTop: -4 }}>
        共 {total} 个文件{rows.length < total ? "，已显示 " + rows.length + " 个" : ""}
        {loading ? "（加载中…）" : ""}
      </p>

      <ul className="file-list">
        {rows.map((r) => (
          <li key={r.id}>
            <span className="file-icon">{kindIcon(r.kind)}</span>
            <span className="file-name" title={r.rel_path}>
              {r.rel_path}
            </span>
            {r.collection_level && <span className="tag lv">{r.collection_level}</span>}
            <span className="file-size">{formatBytes(r.size_bytes)}</span>
            <a className="btn ghost" href={resourceUrl(r.id)} target="_blank" rel="noreferrer">
              打开
            </a>
          </li>
        ))}
      </ul>

      {rows.length < total && (
        <div className="row" style={{ justifyContent: "center", marginTop: 12 }}>
          <button className="btn" onClick={() => void loadMore()} disabled={loading}>
            再加载 {Math.min(PAGE, total - rows.length)} 个
          </button>
        </div>
      )}

      {!loading && total === 0 && <div className="empty">这个筛选条件下没有文件</div>}
    </>
  );
}

/* ---------------- 系列详情（导入成书目的） ---------------- */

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
          ← 全部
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

      <input className="search" placeholder="搜书名" value={q} onChange={(e) => setQ(e.target.value)} />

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
                        <a className="btn ghost" href={"/media/" + encodeURIComponent(f.assetId)} target="_blank" rel="noreferrer">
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

/* ---------------- 总览 ---------------- */

export default function VaultView({
  sub,
  onOpenSeries,
  onOpenCollection,
  onBack,
}: {
  /** hash 里的第二段：col:<体系id> 或 <系列id> */
  sub?: string;
  onOpenSeries: (id: string) => void;
  onOpenCollection: (id: string) => void;
  onBack: () => void;
}) {
  const [lib, setLib] = useState<LibraryPayload | null>(null);
  const [cols, setCols] = useState<CollectionsPayload | null>(null);
  const [error, setError] = useState<string | null>(null);

  const colId = sub && sub.startsWith("col:") ? sub.slice(4) : null;
  const seriesId = colId ? undefined : sub;

  useEffect(() => {
    api.library().then(setLib).catch((e: Error) => setError(e.message));
    api.collections().then(setCols).catch((e: Error) => setError(e.message));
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

  if (!lib || !cols) return <div className="empty">加载中…</div>;

  // 体系详情
  if (colId) {
    const c = cols.collections.find((x) => x.id === colId);
    if (!c) return <div className="empty">没有这个体系</div>;
    return <CollectionDetail collection={c} onBack={onBack} />;
  }

  // 系列详情
  if (seriesId) {
    const s = lib.series.find((x) => x.id === seriesId);
    if (!s) return <div className="empty">没有这个系列</div>;
    return <SeriesDetail series={s} onBack={onBack} />;
  }

  // 总览
  return (
    <>
      <div className="topbar">
        <h1>资料库</h1>
        <span className="spacer" />
        <span className="pill">
          <b>{cols.totals.collections}</b> 个体系
        </span>
        <span className="pill">
          <b>{cols.totals.files}</b> 个文件
        </span>
        <span className="pill">{formatBytes(cols.totals.bytes)}</span>
      </div>

      {lib.series.length > 0 && (
        <section className="vault-block">
          <h2 className="sec-title">已整理的系列</h2>
          <p className="saved-hint" style={{ marginTop: -4 }}>
            导入成书目的资源，按「级别 → 材料类型」浏览。
          </p>
          <div className="series-grid">
            {lib.series.map((s) => (
              <button key={s.id ?? "none"} className="series-card" onClick={() => s.id && onOpenSeries(s.id)}>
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
                  {s.kinds.map((k) => (
                    <span key={k} className="series-kind">
                      {KIND_ICON[k]} {KIND_LABEL[k]}
                    </span>
                  ))}
                </div>
              </button>
            ))}
          </div>
        </section>
      )}

      <section className="vault-block">
        <h2 className="sec-title">资源体系</h2>
        <p className="saved-hint" style={{ marginTop: -4 }}>
          所有素材按来源分好类。点进去可以按级别和类型筛选，视频音频直接在浏览器打开。
        </p>
        <div className="series-grid">
          {cols.collections.map((c) => (
            <button key={c.id} className="series-card" onClick={() => onOpenCollection(c.id)}>
              <div className="series-head">
                <b>{c.name}</b>
                <span className="tag">{c.category}</span>
              </div>
              <div className="series-nums">
                <span>
                  <b>{c.files}</b> 文件
                </span>
                <span>{formatBytes(c.bytes)}</span>
              </div>
              <div className="series-levels">
                {c.levels.slice(0, 8).map((l) => (
                  <span key={l.level} className="tag lv">
                    {l.level}
                  </span>
                ))}
                {c.levels.length > 8 && <span className="tag">+{c.levels.length - 8}</span>}
              </div>
              <div className="series-kinds">
                {c.kinds.slice(0, 5).map((k) => (
                  <span key={k.id} className="series-kind">
                    {kindIcon(k.id)} {kindLabel(k.id)} {k.n}
                  </span>
                ))}
              </div>
            </button>
          ))}
        </div>
      </section>
    </>
  );
}
