import { useCallback, useEffect, useState } from "react";
import { api, fmtBytes, resourceFileUrl } from "../api.ts";
import type { ResourceRow, ResourceStats, RootRow } from "../api.ts";

const PAGE = 100;

const KIND_LABEL: Record<string, string> = {
  video: "视频",
  audio: "音频",
  ebook: "电子书",
  point: "点读",
  zip: "压缩包",
  img: "图片",
  doc: "文档",
  other: "其他",
};

const CAT_LABEL: Record<string, string> = {
  raz: "RAZ",
  ort: "牛津树",
  heinemann: "海尼曼",
  redrocket: "红火箭",
  bigcat: "大猫",
  scholastic: "学乐",
  potato: "小土豆",
  phonics: "自然拼读",
  songs: "儿歌",
  peppa: "小猪佩奇",
  maisy: "小鼠波波",
  piggie: "小猪小象",
  biscuit: "饼干狗",
  flyguy: "苍蝇小子",
  petecat: "皮特猫",
  winnie: "女巫温妮",
  frogtoad: "青蛙与蟾蜍",
  natgeo: "国家地理",
  magicschool: "神奇校车",
  magictree: "神奇树屋",
  dragonmasters: "驯龙大师",
  chapter: "章节书",
  picture: "绘本",
  other: "未归类",
};

export function kindLabel(id: string): string {
  return KIND_LABEL[id] ?? id;
}
export function catLabel(id: string): string {
  return CAT_LABEL[id] ?? id;
}

interface Props {
  onBack: () => void;
}

export default function VaultView({ onBack }: Props) {
  const [roots, setRoots] = useState<RootRow[]>([]);
  const [stats, setStats] = useState<ResourceStats | null>(null);
  const [rows, setRows] = useState<ResourceRow[]>([]);
  const [total, setTotal] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [scanMsg, setScanMsg] = useState<string | null>(null);
  const [scanning, setScanning] = useState(false);

  const [newPath, setNewPath] = useState("");
  const [newName, setNewName] = useState("");

  const [kind, setKind] = useState("all");
  const [cat, setCat] = useState("all");
  const [level, setLevel] = useState("all");
  const [q, setQ] = useState("");
  const [offset, setOffset] = useState(0);

  const [playing, setPlaying] = useState<ResourceRow | null>(null);

  const reloadMeta = useCallback(async () => {
    try {
      const [r, s] = await Promise.all([api.roots(), api.resourceStats()]);
      setRoots(r);
      setStats(s);
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    }
  }, []);

  const search = useCallback(
    async (nextOffset = 0, append = false) => {
      try {
        const d = await api.resources({ kind, cat, level, q, limit: PAGE, offset: nextOffset });
        setRows((prev) => (append ? [...prev, ...d.rows] : d.rows));
        setTotal(d.total);
        setOffset(nextOffset);
        setError(null);
      } catch (e) {
        setError((e as Error).message);
      }
    },
    [kind, cat, level, q]
  );

  useEffect(() => {
    void reloadMeta();
  }, [reloadMeta]);

  useEffect(() => {
    void search(0, false);
  }, [search]);

  async function addRoot() {
    const p = newPath.trim();
    if (!p) return;
    try {
      await api.addRoot({ path: p, name: newName.trim() || undefined });
      setNewPath("");
      setNewName("");
      await reloadMeta();
    } catch (e) {
      setError((e as Error).message);
    }
  }

  async function doScan(rootId?: string) {
    setScanning(true);
    setScanMsg(null);
    try {
      if (rootId) {
        const r = await api.scanRoot(rootId);
        setScanMsg("扫描完成：" + r.scanned + " 个文件");
      } else {
        const r = await api.scanAll();
        setScanMsg(
          r.results.length
            ? r.results.map((x) => x.rootName + "：" + (x.error ?? x.scanned + " 个文件")).join("；")
            : "还没有添加资源目录"
        );
      }
      await reloadMeta();
      await search(0, false);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setScanning(false);
    }
  }

  async function removeRoot(id: string, name: string) {
    if (!window.confirm("移除「" + name + "」？只会删除索引，不会动磁盘上的文件。")) return;
    try {
      await api.removeRoot(id);
      await reloadMeta();
      await search(0, false);
    } catch (e) {
      setError((e as Error).message);
    }
  }

  const playable = (r: ResourceRow) =>
    r.kind === "video" || r.kind === "audio" || (r.kind === "ebook" && r.ext === "pdf") || r.kind === "img";

  return (
    <>
      <div className="topbar">
        <button className="btn ghost" onClick={onBack}>
          ← 返回今日
        </button>
        <h1>资料库</h1>
        <span className="spacer" />
        <span className="pill">
          共 <b>{stats?.total ?? 0}</b> 个文件
        </span>
        <button className="btn primary" disabled={scanning} onClick={() => void doScan()}>
          {scanning ? "扫描中…" : "扫描全部"}
        </button>
      </div>

      {error && <div className="banner error">{error}</div>}
      {scanMsg && <div className="banner warn">{scanMsg}</div>}

      {/* 资源目录 */}
      <section className="vault-block">
        <h2 className="sec-title">资源目录（本地或 NAS 挂载路径）</h2>

        {roots.length === 0 && (
          <p className="saved-hint" style={{ marginTop: -4 }}>
            还没有添加目录。填一个本机可访问的路径，例如 <code>D:\英语资料</code>，或已映射的 NAS 盘
            <code> Z:\素材</code>。
          </p>
        )}

        <ul className="root-list">
          {roots.map((r) => (
            <li key={r.id}>
              <div className="root-main">
                <b>{r.name}</b>
                <span className="root-path">{r.path}</span>
              </div>
              <div className="root-meta">
                <span>{r.file_count} 个文件</span>
                <span>{r.last_scan_at ? "上次扫描 " + r.last_scan_at : "未扫描"}</span>
              </div>
              <div className="row">
                <button className="btn" disabled={scanning} onClick={() => void doScan(r.id)}>
                  扫描
                </button>
                <button className="btn ghost" onClick={() => void removeRoot(r.id, r.name)}>
                  移除
                </button>
              </div>
            </li>
          ))}
        </ul>

        <div className="row" style={{ marginTop: 12 }}>
          <input
            className="search"
            style={{ marginBottom: 0, flex: "1 1 260px" }}
            placeholder="目录路径，例如 D:\英语资料"
            value={newPath}
            onChange={(e) => setNewPath(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && void addRoot()}
          />
          <input
            className="search"
            style={{ marginBottom: 0, flex: "0 1 160px" }}
            placeholder="显示名称（可选）"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
          />
          <button className="btn primary" onClick={() => void addRoot()}>
            添加目录
          </button>
        </div>
      </section>

      {/* 统计 */}
      {stats && stats.total > 0 && (
        <section className="vault-block">
          <h2 className="sec-title">构成</h2>
          <div className="tag-row">
            {stats.byKind.map((k) => (
              <button
                key={k.id}
                className={"chip" + (kind === k.id ? " on" : "")}
                onClick={() => setKind(kind === k.id ? "all" : k.id)}
              >
                {kindLabel(k.id)} {k.n}
                <span className="chip-sub">{fmtBytes(k.bytes)}</span>
              </button>
            ))}
          </div>
          <div className="tag-row" style={{ marginTop: 8 }}>
            {stats.byCat.slice(0, 14).map((c) => (
              <button
                key={c.id}
                className={"chip" + (cat === c.id ? " on" : "")}
                onClick={() => setCat(cat === c.id ? "all" : c.id)}
              >
                {catLabel(c.id)} {c.n}
              </button>
            ))}
          </div>
        </section>
      )}

      {/* 文件列表 */}
      <section className="vault-block">
        <h2 className="sec-title">
          文件 {total > 0 && <span className="saved-hint">（{total} 条）</span>}
        </h2>

        <div className="row" style={{ marginBottom: 10 }}>
          <input
            className="search"
            style={{ marginBottom: 0, flex: "1 1 220px" }}
            placeholder="搜索文件名或路径"
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
          <select className="search" style={{ marginBottom: 0, width: 130 }} value={level} onChange={(e) => setLevel(e.target.value)}>
            <option value="all">全部级别</option>
            {Array.from(new Set((stats?.byLevel ?? []).map((l) => l.id))).map((lv) => (
              <option key={lv} value={lv}>
                {lv}
              </option>
            ))}
          </select>
          {(kind !== "all" || cat !== "all" || level !== "all" || q) && (
            <button
              className="btn ghost"
              onClick={() => {
                setKind("all");
                setCat("all");
                setLevel("all");
                setQ("");
              }}
            >
              清除筛选
            </button>
          )}
        </div>

        {rows.length === 0 && (
          <div className="empty">
            {stats && stats.total > 0 ? "没有匹配的文件" : "还没有索引任何文件，先添加目录并扫描"}
          </div>
        )}

        <ul className="res-list">
          {rows.map((r) => (
            <li key={r.id}>
              <button className="res-main" onClick={() => (playable(r) ? setPlaying(r) : undefined)}>
                <span className="res-path">{r.rel_path}</span>
                <span className="res-tags">
                  <i className="tag">{kindLabel(r.kind)}</i>
                  <i className="tag">{catLabel(r.cat)}</i>
                  {r.level && <i className="tag lv">{r.level}</i>}
                  <i className="tag dim">{fmtBytes(r.size_bytes)}</i>
                </span>
              </button>
              {playable(r) ? (
                <button className="btn ghost res-open" onClick={() => setPlaying(r)}>
                  打开
                </button>
              ) : (
                <a className="btn ghost res-open" href={resourceFileUrl(r.id)} target="_blank" rel="noreferrer">
                  下载
                </a>
              )}
            </li>
          ))}
        </ul>

        {rows.length < total && (
          <div className="row" style={{ marginTop: 12 }}>
            <button className="btn" onClick={() => void search(offset + PAGE, true)}>
              加载更多（还有 {total - rows.length} 条）
            </button>
          </div>
        )}
      </section>

      {playing && (
        <div className="modal-mask" onClick={() => setPlaying(null)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <div className="modal-head">
              <b>
                {playing.name}.{playing.ext}
              </b>
              <button className="btn ghost" onClick={() => setPlaying(null)}>
                关闭
              </button>
            </div>
            {playing.kind === "video" && (
              <video src={resourceFileUrl(playing.id)} controls autoPlay style={{ width: "100%", maxHeight: "70vh" }} />
            )}
            {playing.kind === "audio" && <audio src={resourceFileUrl(playing.id)} controls autoPlay style={{ width: "100%" }} />}
            {playing.kind === "ebook" && playing.ext === "pdf" && (
              <iframe src={resourceFileUrl(playing.id)} title={playing.name} style={{ width: "100%", height: "70vh", border: 0 }} />
            )}
            {playing.kind === "img" && <img src={resourceFileUrl(playing.id)} alt={playing.name} style={{ maxWidth: "100%" }} />}
            <p className="saved-hint" style={{ marginBottom: 0 }}>
              {playing.rel_path}
            </p>
          </div>
        </div>
      )}
    </>
  );
}
