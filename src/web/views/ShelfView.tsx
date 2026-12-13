import { useEffect, useMemo, useState } from "react";
import { api } from "../api.ts";
import type { BookRow, BookStatus, BooksPayload } from "../api.ts";

const STATUS_LABEL: Record<BookStatus, string> = {
  new: "还没读",
  learning: "在读",
  due: "该复习",
  solid: "达标",
  mastered: "已掌握",
};

const FILTERS: Array<{ id: "all" | BookStatus; label: string }> = [
  { id: "all", label: "全部" },
  { id: "due", label: "该复习" },
  { id: "new", label: "还没读" },
  { id: "learning", label: "在读" },
  { id: "solid", label: "达标" },
  { id: "mastered", label: "已掌握" },
];

function Dots({ n, total }: { n: number; total: number }) {
  return (
    <span className="dots" title={n + " / " + total + " 遍"}>
      {Array.from({ length: total }).map((_, i) => (
        <i key={i} className={i < n ? "on" : ""} />
      ))}
    </span>
  );
}

export default function ShelfView({ onBack, onOpenItem }: { onBack: () => void; onOpenItem?: (itemId: string) => void }) {
  const [data, setData] = useState<BooksPayload | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<"all" | BookStatus>("all");
  const [q, setQ] = useState("");
  const [showAdd, setShowAdd] = useState<"none" | "one" | "bulk">("none");
  const [title, setTitle] = useState("");
  const [level, setLevel] = useState("");
  const [bulk, setBulk] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const [pendingDiff, setPendingDiff] = useState<BookRow | null>(null);

  async function reload() {
    try {
      setData(await api.books());
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    }
  }

  useEffect(() => {
    void reload();
  }, []);

  const shown = useMemo(() => {
    const list = data?.books ?? [];
    const kw = q.trim().toLowerCase();
    return list.filter((b) => {
      if (filter !== "all" && b.status !== filter) return false;
      if (!kw) return true;
      return (b.title + " " + (b.level ?? "")).toLowerCase().includes(kw);
    });
  }, [data, filter, q]);

  async function doRead(b: BookRow) {
    try {
      setData(await api.logRead(b.id, 10));
      setPendingDiff(b);
    } catch (e) {
      setError((e as Error).message);
    }
  }

  async function rateDifficulty(b: BookRow, difficulty: string) {
    try {
      setData(await api.setDifficulty(b.id, difficulty));
      setPendingDiff(null);
      setMsg(
        difficulty === "too_hard" || difficulty === "hard"
          ? "记下了：这本书偏难，推荐里会往后退一退"
          : "记下了：难度刚好或偏简单，之后会多推这类"
      );
    } catch (e) {
      setError((e as Error).message);
    }
  }

  async function toggleMastered(b: BookRow) {
    try {
      setData(await api.setMastered(b.id, !b.mastered));
    } catch (e) {
      setError((e as Error).message);
    }
  }

  async function del(b: BookRow) {
    if (!window.confirm("删除《" + b.title + "》？朗读记录也会一起删掉。")) return;
    try {
      await api.removeBook(b.id);
      await reload();
    } catch (e) {
      setError((e as Error).message);
    }
  }

  async function addOne() {
    const t = title.trim();
    if (!t) return;
    try {
      await api.addBook({ title: t, level: level.trim() || null });
      setTitle("");
      setLevel("");
      setShowAdd("none");
      await reload();
    } catch (e) {
      setError((e as Error).message);
    }
  }

  async function addMany() {
    if (!bulk.trim()) return;
    try {
      const r = await api.addBulkBooks(bulk);
      setMsg("批量导入：" + r.added + " 本新增，" + r.skipped + " 本已存在");
      setBulk("");
      setShowAdd("none");
      await reload();
    } catch (e) {
      setError((e as Error).message);
    }
  }

  const stats = data?.stats;

  return (
    <>
      <div className="topbar">
        <h1>我的书架</h1>
        <span className="spacer" />
        <span className="pill">
          共 <b>{data?.books.length ?? 0}</b> 本
        </span>
        <span className="pill">
          🔥 该复习 <b>{stats?.due ?? 0}</b>
        </span>
        <button className="btn" onClick={() => setShowAdd(showAdd === "one" ? "none" : "one")}>
          ＋ 添加单本
        </button>
        <button className="btn" onClick={() => setShowAdd(showAdd === "bulk" ? "none" : "bulk")}>
          批量导入
        </button>
      </div>

      {error && <div className="banner error">{error}</div>}
      {msg && <div className="banner warn">{msg}</div>}

      {pendingDiff && (
        <div className="diff-bar">
          <b>《{pendingDiff.title}》读起来怎么样？</b>
          <div className="row">
            {[
              { v: "easy", t: "太简单了" },
              { v: "right", t: "刚好" },
              { v: "hard", t: "有点难" },
              { v: "too_hard", t: "太难了" },
            ].map((o) => (
              <button key={o.v} className="chip" onClick={() => void rateDifficulty(pendingDiff, o.v)}>
                {o.t}
              </button>
            ))}
            <button className="btn ghost" onClick={() => setPendingDiff(null)}>
              跳过
            </button>
          </div>
        </div>
      )}
      {showAdd === "one" && (
        <div className="vault-block">
          <h2 className="sec-title">添加一本书</h2>
          <div className="row">
            <input
              className="search"
              style={{ marginBottom: 0, flex: "1 1 240px" }}
              placeholder="书名"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && void addOne()}
            />
            <input
              className="search"
              style={{ marginBottom: 0, flex: "0 1 120px" }}
              placeholder="级别（可选）"
              value={level}
              onChange={(e) => setLevel(e.target.value)}
            />
            <button className="btn primary" onClick={() => void addOne()}>
              添加
            </button>
          </div>
        </div>
      )}

      {showAdd === "bulk" && (
        <div className="vault-block">
          <h2 className="sec-title">批量导入</h2>
          <p className="saved-hint" style={{ marginTop: -4 }}>
            每行一本，可以写成 <code>书名 | RAZ B</code>，也可以只写书名。
          </p>
          <textarea
            className="search"
            style={{ minHeight: 120, fontFamily: "ui-monospace, monospace" }}
            placeholder={"My Cat | RAZ B\nThe Dog | RAZ B\nPush | ORT 3"}
            value={bulk}
            onChange={(e) => setBulk(e.target.value)}
          />
          <div className="row">
            <button className="btn primary" onClick={() => void addMany()}>
              导入
            </button>
          </div>
        </div>
      )}

      {data && data.books.length === 0 && (
        <div className="empty">
          书架还是空的。
          <br />
          可以点右上角「添加单本」，或者在「设置备份」里导入 v1 的备份（103 本书会一次迁过来）。
        </div>
      )}

      {data && data.books.length > 0 && (
        <>
          <div className="row" style={{ marginBottom: 12 }}>
            <input
              className="search"
              style={{ marginBottom: 0, flex: "1 1 220px" }}
              placeholder="搜书名"
              value={q}
              onChange={(e) => setQ(e.target.value)}
            />
            {FILTERS.map((f) => (
              <button
                key={f.id}
                className={"chip" + (filter === f.id ? " on" : "")}
                onClick={() => setFilter(f.id)}
              >
                {f.label}
                {f.id !== "all" && stats ? " " + stats[f.id as BookStatus] : ""}
              </button>
            ))}
          </div>

          <ul className="book-list">
            {shown.map((b) => (
              <li key={b.id} className={"book " + b.status}>
                <div className="book-main">
                  <div className="book-title">
                    <b>{b.title}</b>
                    {b.level && <span className="tag lv">{b.level}</span>}
                    <span className={"tag st-" + b.status}>{STATUS_LABEL[b.status]}</span>
                  </div>
                  <div className="book-meta">
                    <Dots n={b.readCount} total={b.target_reads} />
                    <span>读 {b.readCount} 遍</span>
                    {b.lastRead && <span>上次 {b.lastRead}</span>}
                    {b.nextReview && <span>下次 {b.nextReview}</span>}
                    {b.daysOverdue > 0 && <span className="overdue">逾期 {b.daysOverdue} 天</span>}
                    {b.lastDifficulty === "too_hard" && <span className="overdue">上次：太难</span>}
                    {b.lastDifficulty === "hard" && <span className="overdue">上次：偏难</span>}
                    {b.lastDifficulty === "easy" && <span style={{ color: "#14743f" }}>上次：太简单</span>}
                  </div>
                </div>
                <div className="row">
                  {b.item_id && onOpenItem && (
                    <button className="btn primary" onClick={() => onOpenItem(b.item_id!)}>
                      去读
                    </button>
                  )}
                  <button className={"btn" + (b.item_id ? " ghost" : " primary")} onClick={() => void doRead(b)}>
                    记一遍
                  </button>
                  <button className="btn ghost" onClick={() => void toggleMastered(b)}>
                    {b.mastered ? "取消掌握" : "已掌握"}
                  </button>
                  <button className="btn ghost" onClick={() => void del(b)}>
                    删除
                  </button>
                </div>
              </li>
            ))}
          </ul>

          {shown.length === 0 && <div className="empty">这个筛选下没有书</div>}
        </>
      )}

      <div className="row" style={{ marginTop: 20 }}>
        <button className="btn ghost" onClick={onBack}>
          ← 返回今日
        </button>
      </div>
    </>
  );
}
