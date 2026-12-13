import { useEffect, useRef, useState } from "react";
import { api } from "../api.ts";
import type { ChildRow } from "../api.ts";

const AVATARS = ["🐰", "🐻", "🦊", "🐼", "🐨", "🦁", "🐯", "🐸", "🐥", "🦄"];
const LEVELS = ["aa", "A", "B", "C", "D", "E", "F", "G", "H", "I", "J", "K"];

export default function SettingsView() {
  const [child, setChild] = useState<ChildRow | null>(null);
  const [name, setName] = useState("");
  const [avatar, setAvatar] = useState("🐰");
  const [level, setLevel] = useState("B");
  const [targetLevel, setTargetLevel] = useState("G");
  const [msg, setMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);
  const fileRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    api
      .today()
      .then((t) => {
        setChild(t.child);
        setName(t.child.name);
        setAvatar(t.child.avatar ?? "🐰");
        setLevel(t.child.level ?? "B");
        setTargetLevel(t.child.target_level ?? "G");
      })
      .catch((e: Error) => setError(e.message));
  }, []);

  async function save() {
    setMsg(null);
    try {
      const c = await api.updateChild({ name, avatar, level, targetLevel });
      setChild(c);
      setMsg("已保存");
    } catch (e) {
      setError((e as Error).message);
    }
  }

  async function exportBackup() {
    try {
      const data = await (await fetch("/api/export", { headers: { "x-app-password": localStorage.getItem("els.password") ?? "" } })).json();
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = "english-hub-v2-backup-" + new Date().toISOString().slice(0, 10) + ".json";
      a.click();
      URL.revokeObjectURL(a.href);
      setMsg("备份已下载");
    } catch (e) {
      setError((e as Error).message);
    }
  }

  async function importV1File(file: File) {
    setImporting(true);
    setMsg(null);
    setError(null);
    try {
      const text = await file.text();
      const payload = JSON.parse(text);
      const r = await api.importV1(payload);
      setMsg(
        "导入完成：书籍 " +
          r.books +
          " 本、朗读记录 " +
          r.reads +
          " 条、打卡 " +
          r.days +
          " 项、拼读阶段 " +
          r.phonicsStages +
          "、词卡 " +
          r.phonicsWords +
          "、高频词 " +
          r.sightWords +
          "、书单标记 " +
          r.marks +
          (r.error ? "（部分失败：" + r.error + "）" : "")
      );
    } catch (e) {
      setError("导入失败：" + (e as Error).message);
    } finally {
      setImporting(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  return (
    <>
      <div className="topbar">
        <h1>设置备份</h1>
      </div>

      {error && <div className="banner error">{error}</div>}
      {msg && <div className="banner warn">{msg}</div>}

      <section className="vault-block">
        <h2 className="sec-title">孩子信息</h2>

        <div className="form-row">
          <label>名字</label>
          <input className="search" style={{ marginBottom: 0 }} value={name} onChange={(e) => setName(e.target.value)} />
        </div>

        <div className="form-row">
          <label>头像</label>
          <div className="tag-row">
            {AVATARS.map((a) => (
              <button key={a} className={"word" + (avatar === a ? " known" : "")} onClick={() => setAvatar(a)}>
                {a}
              </button>
            ))}
          </div>
        </div>

        <div className="form-row">
          <label>当前级别</label>
          <select className="search" style={{ marginBottom: 0, width: 120 }} value={level} onChange={(e) => setLevel(e.target.value)}>
            {LEVELS.map((l) => (
              <option key={l} value={l}>
                RAZ {l}
              </option>
            ))}
          </select>
          <label style={{ marginLeft: 16 }}>目标级别</label>
          <select
            className="search"
            style={{ marginBottom: 0, width: 120 }}
            value={targetLevel}
            onChange={(e) => setTargetLevel(e.target.value)}
          >
            {LEVELS.map((l) => (
              <option key={l} value={l}>
                RAZ {l}
              </option>
            ))}
          </select>
        </div>

        <div className="row" style={{ marginTop: 10 }}>
          <button className="btn primary" onClick={() => void save()}>
            保存
          </button>
          {child && <span className="saved-hint">当前：{child.name} · RAZ {child.level}</span>}
        </div>
      </section>

      <section className="vault-block">
        <h2 className="sec-title">备份与迁移</h2>

        <div className="row" style={{ marginBottom: 14 }}>
          <button className="btn" onClick={() => void exportBackup()}>
            导出 v2 备份（JSON）
          </button>
          <span className="saved-hint">包含孩子、进度、打卡、录音清单、书单标记、拼读与高频词</span>
        </div>

        <div className="row">
          <label className="btn" style={{ cursor: "pointer" }}>
            {importing ? "导入中…" : "导入 v1 备份"}
            <input
              ref={fileRef}
              type="file"
              accept="application/json,.json"
              style={{ display: "none" }}
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void importV1File(f);
              }}
            />
          </label>
          <span className="saved-hint">
            在旧版单文件页面里点「设置备份 → 导出」，把下载的 JSON 选进来即可
          </span>
        </div>
      </section>

      <section className="vault-block">
        <h2 className="sec-title">目录约定</h2>
        <ul style={{ margin: 0, paddingLeft: 20, fontSize: 13, lineHeight: 1.9, color: "#3a4256" }}>
          <li>
            <code>data/</code> 数据库、录音 — 备份就复制这个目录
          </li>
          <li>
            <code>media/</code> 素材（只读）
          </li>
          <li>资料库里的目录可以是本地盘，也可以是已映射的 NAS 盘</li>
        </ul>
      </section>
    </>
  );
}
