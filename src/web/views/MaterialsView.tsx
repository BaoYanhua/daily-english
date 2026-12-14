import { useEffect, useMemo, useState } from "react";
import { api, mediaUrl } from "../api.ts";
import type { LibrarySeries, MaterialsPayload } from "../api.ts";

const TITLES: Record<string, { title: string; hint: string }> = {
  practice: {
    title: "配套练习",
    hint: "每本绘本配套的练习页（Worksheet）和练习册（Workbook）。打印出来做，或者对着屏幕读题。",
  },
  guide: {
    title: "家长导读",
    hint: "每本书的 Lesson Plan（教案）：这本书要教什么、怎么问问题、重点词是哪些。",
  },
  assessment: {
    title: "测评材料",
    hint: "Benchmark 短文和跑读记录表，用来定期检查孩子是不是可以升级了。",
  },
  point: {
    title: "点读资源",
    hint: "点读笔文件（.kes），需要用点读笔点读，电脑上打不开。列在这里方便你知道哪些书有点读版。",
  },
};

type MaterialTab = "practice" | "guide" | "assessment";

const TABS: Array<{ id: MaterialTab; icon: string; label: string }> = [
  { id: "practice", icon: "✏️", label: "配套练习" },
  { id: "guide", icon: "🧑‍🏫", label: "家长导读" },
  { id: "assessment", icon: "🎯", label: "测评材料" },
];

export default function MaterialsView({ initialKind }: { initialKind?: MaterialTab }) {
  const [kind, setKind] = useState<MaterialTab>(initialKind ?? "practice");
  const [data, setData] = useState<MaterialsPayload | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [open, setOpen] = useState<string | null>(null);
  const [seriesList, setSeriesList] = useState<LibrarySeries[]>([]);
  const [series, setSeries] = useState<string>("all");

  const meta = TITLES[kind] ?? { title: "配套资源", hint: "" };
  void meta.title;

  useEffect(() => {
    api
      .library()
      .then((l) => setSeriesList(l.series))
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    setData(null);
    api
      .materials(kind, { series: series === "all" ? null : series })
      .then(setData)
      .catch((e: Error) => setError(e.message));
  }, [kind, series]);

  const shown = useMemo(() => {
    const list = data?.books ?? [];
    const kw = q.trim().toLowerCase();
    if (!kw) return list;
    return list.filter((b) => (b.title + " " + (b.level ?? "")).toLowerCase().includes(kw));
  }, [data, q]);

  if (error) return <div className="banner error">{error}</div>;
  if (!data) return <div className="empty">加载中…</div>;

  const roleList = Object.entries(data.stats.byRole)
    .map(([r, n]) => {
      const label = data.books.flatMap((b) => b.files).find((f) => f.role === r)?.roleLabel ?? r;
      return label + " " + n;
    })
    .join(" · ");

  return (
    <>
      <div className="topbar">
        <h1>配套材料</h1>
        <span className="spacer" />
        <span className="pill">
          <b>{data.stats.books}</b> 本书
        </span>
        <span className="pill">
          <b>{data.stats.files}</b> 个文件
        </span>
      </div>

      <div className="nav" style={{ marginBottom: 10 }}>
        {TABS.map((t) => (
          <button key={t.id} className={kind === t.id ? "on" : ""} onClick={() => setKind(t.id)}>
            {t.icon} {t.label}
          </button>
        ))}
      </div>

      <p className="saved-hint" style={{ marginTop: -4 }}>
        {meta.hint}
      </p>

      {roleList && (
        <p className="saved-hint" style={{ marginTop: 2 }}>
          {roleList}
        </p>
      )}

      {data.books.length === 0 && (
        <div className="empty">
          还没有这类材料。
          <br />
          把 RAZ 资源包导入后就有了。
        </div>
      )}

      {data.books.length > 0 && (
        <>
          <div className="row" style={{ marginBottom: 10 }}>
            <select
              className="search"
              style={{ marginBottom: 0, width: 180 }}
              value={series}
              onChange={(e) => setSeries(e.target.value)}
            >
              <option value="all">全部系列</option>
              {seriesList.map((s) => (
                <option key={s.id ?? s.name} value={s.id ?? ""}>
                  {s.name}
                </option>
              ))}
            </select>
            <input
              className="search"
              style={{ marginBottom: 0, flex: 1 }}
              placeholder="搜书名"
              value={q}
              onChange={(e) => setQ(e.target.value)}
            />
          </div>

          <ul className="res-list">
            {shown.map((b) => {
              const isOpen = open === b.itemId;
              return (
                <li key={b.itemId} style={{ flexDirection: "column", alignItems: "stretch" }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "6px 0" }}>
                    <b style={{ fontSize: 14 }}>{b.title}</b>
                    {b.level && <span className="tag lv">{b.level}</span>}
                    <span className="saved-hint">{b.files.length} 个文件</span>
                    <span className="spacer" style={{ flex: 1 }} />
                    <button className="btn ghost" onClick={() => setOpen(isOpen ? null : b.itemId)}>
                      {isOpen ? "收起" : "展开"}
                    </button>
                  </div>

                  {isOpen && (
                    <div style={{ paddingLeft: 4, paddingBottom: 8 }}>
                      {b.files.map((f) => (
                        <div
                          key={f.assetId}
                          style={{ display: "flex", alignItems: "center", gap: 10, padding: "4px 0" }}
                        >
                          <span className="tag">{f.roleLabel}</span>
                          <span className="saved-hint" style={{ flex: 1, wordBreak: "break-all" }}>
                            {f.file}
                          </span>
                          {f.playable ? (
                            <a
                              className="btn ghost"
                              href={mediaUrl(f.assetId)}
                              target="_blank"
                              rel="noreferrer"
                            >
                              打开
                            </a>
                          ) : (
                            <span className="saved-hint">需要点读笔</span>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>

          {shown.length === 0 && <div className="empty">没有匹配的书</div>}
        </>
      )}
    </>
  );
}
