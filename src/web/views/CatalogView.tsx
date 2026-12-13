import { useEffect, useMemo, useState } from "react";
import { api } from "../api.ts";
import type { CatalogRow, CoveragePayload } from "../api.ts";

export default function CatalogView() {
  const [rows, setRows] = useState<CatalogRow[]>([]);
  const [groups, setGroups] = useState<Array<{ lv: string; n: number; bought: number }>>([]);
  const [error, setError] = useState<string | null>(null);
  const [lv, setLv] = useState("all");
  const [q, setQ] = useState("");
  const [onlyUnbought, setOnlyUnbought] = useState(false);
  const [cov, setCov] = useState<CoveragePayload | null>(null);
  const [added, setAdded] = useState<Record<string, boolean>>({});
  const [msg, setMsg] = useState<string | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [urlDraft, setUrlDraft] = useState("");

  async function reload() {
    try {
      const d = await api.catalog();
      setRows(d.rows);
      setGroups(d.groups);
      setError(null);
      api.coverage().then(setCov).catch(() => undefined);
    } catch (e) {
      setError((e as Error).message);
    }
  }

  useEffect(() => {
    void reload();
  }, []);

  const shown = useMemo(() => {
    const kw = q.trim().toLowerCase();
    return rows.filter((r) => {
      if (lv !== "all" && r.lv !== lv) return false;
      if (onlyUnbought && r.boughtAt) return false;
      if (!kw) return true;
      return (r.cn + " " + r.en + " " + r.note).toLowerCase().includes(kw);
    });
  }, [rows, lv, q, onlyUnbought]);

  async function addToShelf(r: CatalogRow) {
    try {
      await api.addBook({ title: r.cn, level: r.lv });
      setAdded((prev) => ({ ...prev, [r.id]: true }));
      setMsg("《" + r.cn + "》已加入书架");
    } catch (e) {
      setError((e as Error).message);
    }
  }

  async function toggleBought(r: CatalogRow) {
    setRows((prev) => prev.map((x) => (x.id === r.id ? { ...x, boughtAt: x.boughtAt ? null : "pending" } : x)));
    try {
      await api.markCatalog(r.id, { bought: !r.boughtAt });
      await reload();
    } catch (e) {
      setError((e as Error).message);
      await reload();
    }
  }

  async function saveUrl(r: CatalogRow) {
    try {
      await api.markCatalog(r.id, { ebookUrl: urlDraft.trim() || null });
      setEditing(null);
      setUrlDraft("");
      await reload();
    } catch (e) {
      setError((e as Error).message);
    }
  }

  const totalBought = rows.filter((r) => r.boughtAt).length;

  return (
    <>
      <div className="topbar">
        <h1>经典书单</h1>
        <span className="spacer" />
        <span className="pill">
          已买 <b>{totalBought}</b> / {rows.length} 套
        </span>
        {cov && (
          <span className="pill" title="根据资料库扫描结果自动匹配">
            文件已有 <b>{cov.stats.catalogOwned}</b> 套
          </span>
        )}
      </div>

      {error && <div className="banner error">{error}</div>}
      {msg && <div className="banner warn">{msg}</div>}

      <div className="row" style={{ marginBottom: 12 }}>
        <input
          className="search"
          style={{ marginBottom: 0, flex: "1 1 220px" }}
          placeholder="搜索书名 / 英文名"
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
        <button
          className={"chip" + (onlyUnbought ? " on" : "")}
          onClick={() => setOnlyUnbought((v) => !v)}
        >
          只看没买的
        </button>
      </div>

      <div className="tag-row" style={{ marginBottom: 14 }}>
        <button className={"chip" + (lv === "all" ? " on" : "")} onClick={() => setLv("all")}>
          全部 {rows.length}
        </button>
        {groups.map((g) => (
          <button key={g.lv} className={"chip" + (lv === g.lv ? " on" : "")} onClick={() => setLv(g.lv)}>
            {g.lv} <span className="chip-sub">{g.bought}/{g.n}</span>
          </button>
        ))}
      </div>

      {shown.length === 0 && <div className="empty">没有匹配的书单</div>}

      <ul className="res-list">
        {shown.map((r) => (
          <li key={r.id} style={{ alignItems: "flex-start" }}>
            <div style={{ flex: 1, minWidth: 0, padding: "6px 0" }}>
              <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                <b style={{ fontSize: 14 }}>{r.cn}</b>
                <span className="tag lv">{r.lv}</span>
                <span className="tag">{r.type}</span>
                {r.boughtAt && <span className="tag" style={{ background: "#eafaf0", color: "#14743f" }}>已买</span>}
                {cov?.catalog.find((c) => c.id === r.id)?.matched && (
                  <span className="tag" style={{ background: "#e0f2fe", color: "#0369a1" }} title="资料库里找到了对应文件">
                    文件已有
                  </span>
                )}
              </div>
              <div className="saved-hint" style={{ marginTop: 3 }}>
                {r.en}
                {r.note ? " · " + r.note : ""}
              </div>

              {editing === r.id ? (
                <div className="row" style={{ marginTop: 6 }}>
                  <input
                    className="search"
                    style={{ marginBottom: 0, flex: 1, minWidth: 200 }}
                    placeholder="电子版链接 https://..."
                    value={urlDraft}
                    onChange={(e) => setUrlDraft(e.target.value)}
                  />
                  <button className="btn primary" onClick={() => void saveUrl(r)}>
                    保存
                  </button>
                  <button className="btn ghost" onClick={() => setEditing(null)}>
                    取消
                  </button>
                </div>
              ) : (
                <div className="row" style={{ marginTop: 6 }}>
                  {r.ebookUrl ? (
                    <a className="chip" href={r.ebookUrl} target="_blank" rel="noreferrer" style={{ textDecoration: "none" }}>
                      打开电子版
                    </a>
                  ) : null}
                  <button
                    className="btn ghost"
                    onClick={() => {
                      setEditing(r.id);
                      setUrlDraft(r.ebookUrl ?? "");
                    }}
                  >
                    {r.ebookUrl ? "改链接" : "加电子版链接"}
                  </button>
                  <button className="btn ghost" disabled={!!added[r.id]} onClick={() => void addToShelf(r)}>
                    {added[r.id] ? "已加入书架" : "加入书架"}
                  </button>
                </div>
              )}
            </div>

            <button className={"btn" + (r.boughtAt ? " ghost" : " primary")} onClick={() => void toggleBought(r)}>
              {r.boughtAt ? "取消已买" : "标记已买"}
            </button>
          </li>
        ))}
      </ul>
    </>
  );
}
