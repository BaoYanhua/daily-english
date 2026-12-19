import { useEffect, useRef, useState } from "react";
import { api } from "../api.ts";
import type { ChildRow } from "../api.ts";

const AVATARS = ["🐰", "🐻", "🦊", "🐼", "🐨", "🦁", "🐯", "🐸", "🐥", "🦄"];
const LEVELS = ["AA", "A", "B", "C", "D", "E", "F", "G", "H", "I", "J", "K"];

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

  // 极空间
  const [nas, setNas] = useState<{ configured: boolean; url: string | null; username: string | null } | null>(null);
  const [nasPath, setNasPath] = useState("/");
  const [nasMsg, setNasMsg] = useState<string | null>(null);
  const [nasBusy, setNasBusy] = useState(false);

  // 手机 / 平板访问入口
  const [net, setNet] = useState<{ port: number; urls: string[]; qr: string | null } | null>(null);

  useEffect(() => {
    api
      .network()
      .then(setNet)
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    api
      .nasStatus()
      .then(setNas)
      .catch(() => undefined);
  }, []);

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

  async function testNas() {
    setNasBusy(true);
    setNasMsg(null);
    try {
      const r = await api.nasTest(nasPath);
      if (r.ok) {
        setNasMsg(
          "连接成功：" + r.count + " 项（" + r.dirs + " 个目录）" + (r.sample?.length ? "\n" + r.sample.join("\n") : "")
        );
      } else {
        setNasMsg("失败：" + (r.error ?? "未知"));
      }
    } catch (e) {
      setNasMsg("失败：" + (e as Error).message);
    } finally {
      setNasBusy(false);
    }
  }

  async function addNasRoot() {
    setNasBusy(true);
    setNasMsg(null);
    try {
      const row = await api.addRoot({ path: nasPath, kind: "webdav", name: "极空间 " + nasPath });
      setNasMsg("已添加资源根：" + row.name + "，去资料库点「扫描」即可索引");
    } catch (e) {
      setNasMsg("失败：" + (e as Error).message);
    } finally {
      setNasBusy(false);
    }
  }

  /** NAS 换了 IP（DHCP）时：扫局域网重新找，找到会写回 nas.json 并立刻生效 */
  async function rediscoverNas() {
    setNasBusy(true);
    setNasMsg(null);
    try {
      const r = await api.nasRediscover();
      if (r.ok && r.url) {
        setNasMsg("找到 NAS：" + r.url + (r.changed ? "（地址变了，已写回 data/nas.json 并立刻生效）" : "（地址没变）"));
        setNas(await api.nasStatus());
      } else {
        setNasMsg("没找到：" + (r.error ?? "未知"));
      }
    } catch (e) {
      setNasMsg("失败：" + (e as Error).message);
    } finally {
      setNasBusy(false);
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
        <h2 className="sec-title">手机 / 平板访问</h2>

        {!net && <p className="saved-hint">读取中…</p>}

        {net && net.urls.length === 0 && (
          <p className="saved-hint" style={{ marginTop: -4 }}>
            没检测到局域网地址 —— 先让这台电脑连上 Wi-Fi（手机 / 平板要和它在同一个网络）。
          </p>
        )}

        {net && net.urls.length > 0 && (
          <div className="lan-box">
            <div style={{ minWidth: 0 }}>
              <p className="saved-hint" style={{ marginTop: -4 }}>
                手机、平板连上<b>同一个 Wi-Fi</b>，浏览器打开下面任一地址（或直接扫右边的码）：
              </p>
              {net.urls.map((u) => (
                <div key={u} className="lan-url">
                  <code>{u}</code>
                </div>
              ))}
              <p className="saved-hint">
                打开后可以在浏览器菜单里「添加到主屏幕」，以后一点就开。
                <br />
                打不开的话：确认手机没连到别的 Wi-Fi / 热点；电脑防火墙要允许 Node.js。
              </p>
            </div>
            {net.qr && <img className="lan-qr" src={net.qr} alt="手机访问二维码" />}
          </div>
        )}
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
        <h2 className="sec-title">极空间 NAS（WebDAV）</h2>

        {!nas && <p className="saved-hint">读取配置中…</p>}

        {nas && !nas.configured && (
          <>
            <p className="saved-hint" style={{ marginTop: -4 }}>
              还没有配置。在 <code>data/nas.json</code> 里填好极空间的 WebDAV 地址和账号密码，然后重启服务。
            </p>
            <pre className="code-block">{'{\n  "url": "http://<你的NAS地址>:5005",\n  "username": "你的账号",\n  "password": "你的密码"\n}'}</pre>
          </>
        )}

        {nas && nas.configured && (
          <>
            <p className="saved-hint" style={{ marginTop: -4 }}>
              已连接 <b>{nas.url}</b>（账号 {nas.username}）
            </p>
            <div className="row" style={{ marginBottom: 8 }}>
              <button className="btn" disabled={nasBusy} onClick={() => void rediscoverNas()}>
                🔄 NAS 换了 IP？重新找一下
              </button>
              <span className="saved-hint">会在局域网里扫 5005 端口、用 nas.json 里的账号确认，找到就写回 nas.json 并立刻生效</span>
            </div>
            <div className="row">
              <input
                className="search"
                style={{ marginBottom: 0, flex: 1 }}
                placeholder="要访问的远程路径，例如 / 或 /RAZ"
                value={nasPath}
                onChange={(e) => setNasPath(e.target.value)}
              />
              <button className="btn" disabled={nasBusy} onClick={() => void testNas()}>
                测试连接
              </button>
              <button className="btn primary" disabled={nasBusy} onClick={() => void addNasRoot()}>
                添加为资源目录
              </button>
            </div>
            {nasMsg && <pre className="code-block" style={{ marginTop: 10 }}>{nasMsg}</pre>}
          </>
        )}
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
