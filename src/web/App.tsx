import { useCallback, useEffect, useState } from "react";
import { api, getPassword, setPassword } from "./api.ts";
import type { ShelfPayload, TodayPayload } from "./api.ts";
import HomeView from "./views/HomeView.tsx";
import ShelfView from "./views/ShelfView.tsx";
import VaultView from "./views/VaultView.tsx";
import MapView from "./views/MapView.tsx";
import GrowthView from "./views/GrowthView.tsx";
import ItemView from "./views/ItemView.tsx";

type Tab = "today" | "shelf" | "catalog" | "vault" | "map" | "phonics" | "logs" | "settings";
type View = { t: "tab"; tab: Tab } | { t: "item"; itemId: string };

const MENU: Array<{ id: Tab; icon: string; label: string }> = [
  { id: "today", icon: "📅", label: "今日任务" },
  { id: "shelf", icon: "📚", label: "我的书架" },
  { id: "catalog", icon: "🗂️", label: "经典书单" },
  { id: "vault", icon: "🗃️", label: "资料库" },
  { id: "map", icon: "🗺️", label: "资源地图" },
  { id: "phonics", icon: "🔤", label: "拼读闯关" },
  { id: "logs", icon: "📊", label: "记录统计" },
  { id: "settings", icon: "⚙️", label: "设置备份" },
];

/** 极简 hash 路由：刷新不会回首页，也能直接分享某个页面 */
function parseHash(): View {
  const h = location.hash.replace(/^#\/?/, "");
  if (h.startsWith("item/")) return { t: "item", itemId: decodeURIComponent(h.slice(5)) };
  const tab = MENU.find((t) => t.id === h);
  return { t: "tab", tab: tab ? tab.id : "today" };
}

function hashOf(v: View): string {
  return v.t === "item" ? "#/item/" + encodeURIComponent(v.itemId) : "#/" + v.tab;
}

/** 还没实现的模块先给一个说明页，菜单点了有反馈 */
function ComingSoon({ title, items }: { title: string; items: string[] }) {
  return (
    <>
      <div className="topbar">
        <h1>{title}</h1>
      </div>
      <div className="vault-block">
        <p className="saved-hint" style={{ marginTop: 0 }}>
          这个模块还没迁移完成，计划包含：
        </p>
        <ul style={{ margin: 0, paddingLeft: 20, fontSize: 13, lineHeight: 2, color: "#3a4256" }}>
          {items.map((x) => (
            <li key={x}>{x}</li>
          ))}
        </ul>
      </div>
    </>
  );
}

export default function App() {
  const [view, setViewState] = useState<View>(() => parseHash());

  const setView = useCallback((v: View) => {
    setViewState(v);
    const h = hashOf(v);
    if (location.hash !== h) location.hash = h;
  }, []);

  useEffect(() => {
    const onHash = () => setViewState(parseHash());
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  const [today, setToday] = useState<TodayPayload | null>(null);
  const [shelf, setShelf] = useState<ShelfPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [pw, setPw] = useState(getPassword());

  const loadToday = useCallback(async () => {
    setLoading(true);
    try {
      const d = await api.today();
      setToday(d);
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, []);

  const loadShelf = useCallback(async () => {
    try {
      setShelf(await api.shelf());
    } catch {
      /* 侧边栏统计拿不到不影响主流程 */
    }
  }, []);

  useEffect(() => {
    void loadToday();
    void loadShelf();
  }, [loadToday, loadShelf]);

  useEffect(() => {
    document.title = today ? "英语学习中心 · " + today.child.name : "英语学习中心 v2";
  }, [today]);

  const toggle = useCallback(
    async (taskId: string, done: boolean) => {
      setToday((prev) =>
        prev ? { ...prev, tasks: prev.tasks.map((t) => (t.id === taskId ? { ...t, done } : t)) } : prev
      );
      try {
        const r = await api.completeTask({ task: taskId, done });
        setToday((prev) =>
          prev
            ? {
                ...prev,
                tasks: prev.tasks.map((t) => (t.id === taskId && r.task ? r.task : t)),
                stats: r.stats,
              }
            : prev
        );
        setError(null);
      } catch (e) {
        setError((e as Error).message);
        void loadToday();
      }
    },
    [loadToday]
  );

  const goTab = useCallback(
    (tab: Tab) => {
      setView({ t: "tab", tab });
      if (tab === "today") void loadToday();
      if (tab === "shelf") void loadShelf();
    },
    [loadToday, loadShelf]
  );

  const backToToday = useCallback(() => {
    setView({ t: "tab", tab: "today" });
    void loadToday();
  }, [loadToday, setView]);

  const activeTab: Tab = view.t === "tab" ? view.tab : "today";
  const kid = today?.child;
  const stats = today?.stats;

  return (
    <div className="shell">
      <aside className="sidebar">
        <div className="brand">
          <span className="brand-logo">🌱</span>
          <div>
            <div className="brand-name">英语学习中心</div>
            <div className="brand-sub">READING HUB</div>
          </div>
        </div>

        {kid && (
          <div className="kid-card">
            <div className="kid-top">
              <span className="kid-avatar">{kid.avatar ?? "🐰"}</span>
              <div>
                <div className="kid-name">{kid.name}</div>
                <div className="kid-level">RAZ {kid.level ?? "B"}</div>
              </div>
            </div>
            <div className="kid-stats">
              <span title="连续打卡">🔥 {stats?.streak ?? 0} 天</span>
              <span title="累计星星">⭐ {stats?.starsTotal ?? 0}</span>
              <span title="书架书本">📚 {shelf?.totals.items ?? 0}</span>
            </div>
          </div>
        )}

        <nav className="menu">
          {MENU.map((m) => (
            <button
              key={m.id}
              className={activeTab === m.id && view.t === "tab" ? "on" : ""}
              onClick={() => goTab(m.id)}
            >
              <span className="menu-icon">{m.icon}</span>
              {m.label}
            </button>
          ))}
        </nav>
      </aside>

      <main className="content">
        {view.t === "tab" && view.tab === "today" && (
          <HomeView
            today={today}
            loading={loading}
            error={error}
            onOpenItem={(itemId) => setView({ t: "item", itemId })}
            onBrowse={() => goTab("shelf")}
            onGrowth={() => goTab("logs")}
            onToggle={(taskId, done) => void toggle(taskId, done)}
            onRetry={() => void loadToday()}
          />
        )}

        {view.t === "tab" && view.tab === "shelf" && (
          <ShelfView onOpenItem={(itemId) => setView({ t: "item", itemId })} onBack={backToToday} />
        )}

        {view.t === "tab" && view.tab === "vault" && <VaultView onBack={backToToday} />}

        {view.t === "tab" && view.tab === "map" && <MapView />}

        {view.t === "tab" && view.tab === "logs" && <GrowthView onBack={backToToday} />}

        {view.t === "tab" && view.tab === "catalog" && (
          <ComingSoon
            title="经典书单"
            items={["73 套 RAZ 平行书单，按级别浏览", "标记已买 / 未买", "每套可存电子版链接", "一键加入我的书架"]}
          />
        )}

        {view.t === "tab" && view.tab === "phonics" && (
          <ComingSoon
            title="拼读闯关"
            items={["7 个阶段：26 字母音 → CVC → 字母组合 → 长元音", "词卡翻卡与发音", "阶段完成打卡", "跟读录音"]}
          />
        )}

        {view.t === "tab" && view.tab === "settings" && (
          <ComingSoon
            title="设置备份"
            items={["孩子名字 / 头像 / 当前级别 / 目标级别", "每日目标时长", "导出全部数据为 JSON", "导入 v1 备份（把 103 本书、114 颗星迁过来）", "重置"]}
          />
        )}

        {view.t === "item" && <ItemView itemId={view.itemId} onBack={backToToday} />}

        {error && /401|unauthorized/i.test(error) && (
          <div className="banner warn" style={{ marginTop: 20 }}>
            这个站点设置了访问密码，填一次就会记住：
            <div className="row" style={{ marginTop: 8 }}>
              <input
                className="search"
                style={{ marginBottom: 0, flex: 1 }}
                type="password"
                value={pw}
                onChange={(e) => setPw(e.target.value)}
                placeholder="访问密码"
              />
              <button
                className="btn primary"
                onClick={() => {
                  setPassword(pw);
                  window.location.reload();
                }}
              >
                保存
              </button>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
