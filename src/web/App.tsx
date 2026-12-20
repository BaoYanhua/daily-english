import { useCallback, useEffect, useState } from "react";
import { api, getPassword, setPassword } from "./api.ts";
import type { BooksPayload, TodayPayload } from "./api.ts";
import HomeView from "./views/HomeView.tsx";
import ShelfView from "./views/ShelfView.tsx";
import VaultView from "./views/VaultView.tsx";
import MapView from "./views/MapView.tsx";
import CatalogView from "./views/CatalogView.tsx";
import PhonicsView from "./views/PhonicsView.tsx";
import SettingsView from "./views/SettingsView.tsx";
import PlacementView from "./views/PlacementView.tsx";
import MaterialsView from "./views/MaterialsView.tsx";
import MediaView from "./views/MediaView.tsx";
import AnimationView from "./views/AnimationView.tsx";
import RoadmapView from "./views/RoadmapView.tsx";
import ErrorBoundary from "./components/ErrorBoundary.tsx";
import SightView from "./views/SightView.tsx";
import GrowthView from "./views/GrowthView.tsx";
import ItemView from "./views/ItemView.tsx";

type Tab =
  | "today" | "roadmap" | "shelf" | "cartoon" | "audio" | "phonics" | "sight"
  | "vault" | "materials"
  | "catalog" | "map" | "logs" | "settings";
type View = { t: "tab"; tab: Tab; sub?: string } | { t: "item"; itemId: string };

const MENU_GROUPS: Array<{ label: string; items: Array<{ id: Tab; icon: string; label: string; kid?: boolean }> }> = [
  {
    label: "每天",
    items: [
      { id: "today", icon: "📅", label: "今日任务", kid: true },
      { id: "shelf", icon: "📚", label: "我的书架", kid: true },
      { id: "cartoon", icon: "📺", label: "动画", kid: true },
      { id: "audio", icon: "🎧", label: "音频", kid: true },
      { id: "phonics", icon: "🔤", label: "拼读闯关", kid: true },
      { id: "sight", icon: "✨", label: "高频词", kid: true },
    ],
  },
  {
    label: "家长看板",
    items: [
      { id: "roadmap", icon: "🎯", label: "学习路线" },
    ],
  },
  {
    label: "配套资源",
    items: [
      { id: "vault", icon: "🗃️", label: "资料库" },
      { id: "materials", icon: "🎒", label: "配套材料" },
    ],
  },
  {
    label: "更多",
    items: [
      { id: "catalog", icon: "🗂️", label: "经典书单" },
      { id: "map", icon: "🗺️", label: "资源地图" },
      { id: "logs", icon: "📊", label: "记录统计" },
      { id: "settings", icon: "⚙️", label: "设置备份" },
    ],
  },
];

const MENU = MENU_GROUPS.flatMap((g) => g.items);
const KID_MENU = MENU.filter((m) => m.kid);

/** 极简 hash 路由：刷新不会回首页，也能直接分享某个页面 */
function parseHash(): View {
  const h = location.hash.replace(/^#\/?/, "");
  if (h.startsWith("item/")) return { t: "item", itemId: decodeURIComponent(h.slice(5)) };
  const [tabId, sub] = h.split("/");
  if (tabId === "placement") return { t: "tab", tab: "logs", sub: "placement" };
  const tab = MENU.find((t) => t.id === tabId);
  return { t: "tab", tab: tab ? tab.id : "today", sub: sub || undefined };
}

function hashOf(v: View): string {
  return v.t === "item" ? "#/item/" + encodeURIComponent(v.itemId) : "#/" + v.tab + (v.sub ? "/" + v.sub : "");
}

/** 还没实现的模块先给一个说明页，菜单点了有反馈 */

export default function App() {
  const [view, setViewState] = useState<View>(() => parseHash());
  /** 小朋友模式：菜单只留孩子用得上的 6 个；点底部按钮切给家长看全量 */
  const [kidMode, setKidMode] = useState<boolean>(() => {
    try {
      return localStorage.getItem("kidMode") !== "0";
    } catch {
      return true;
    }
  });
  const toggleKidMode = useCallback(() => {
    setKidMode((m) => {
      const next = !m;
      try {
        localStorage.setItem("kidMode", next ? "1" : "0");
      } catch {
        /* ignore */
      }
      return next;
    });
  }, []);

  /** 左侧菜单：可以收起来（读书 / 小屏时更宽敞）。记住选择 */
  const [sidebarOpen, setSidebarOpen] = useState<boolean>(() => {
    try {
      return localStorage.getItem("sidebarOpen") !== "0";
    } catch {
      return true;
    }
  });
  const toggleSidebar = useCallback(() => {
    setSidebarOpen((o) => {
      const next = !o;
      try {
        localStorage.setItem("sidebarOpen", next ? "1" : "0");
      } catch {
        /* ignore */
      }
      return next;
    });
  }, []);
  /** 满屏阅读：打开书页时自动进入（隐藏侧栏、内容区无边距）；离开书页恢复原来的侧栏开关 */
  const [readingMode, setReadingMode] = useState(false);
  const showSidebar = sidebarOpen && !readingMode;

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
  const [books, setBooks] = useState<BooksPayload | null>(null);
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
      setBooks(await api.books());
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
    (tab: Tab, sub?: string) => {
      setView({ t: "tab", tab, sub });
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

  // 小朋友模式下如果停在「家长菜单」的页面（比如手动改过 hash）→ 回今日任务
  useEffect(() => {
    if (!kidMode || view.t !== "tab") return;
    if (!KID_MENU.some((m) => m.id === view.tab)) {
      setView({ t: "tab", tab: "today" });
    }
  }, [kidMode, view, setView]);

  const menuGroups = MENU_GROUPS.map((g) => ({
    ...g,
    items: kidMode ? g.items.filter((m) => m.kid) : g.items,
  })).filter((g) => g.items.length > 0);

  return (
    <div className={"shell" + (showSidebar ? "" : " no-sidebar")}>
      {showSidebar && (
      <aside className="sidebar">
        <div className="brand">
          <span className="brand-logo">🌱</span>
          <div>
            <div className="brand-name">英语学习中心</div>
            <div className="brand-sub">READING HUB</div>
          </div>
          <button
            className="sidebar-collapse"
            onClick={toggleSidebar}
            title="收起左侧菜单（读书时更宽敞）"
            aria-label="收起左侧菜单"
          >
            «
          </button>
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
            {!kidMode && (
              <div className="kid-stats">
                <span title="连续打卡">🔥 {stats?.streak ?? 0} 天</span>
                <span title="累计星星">⭐ {stats?.starsTotal ?? 0}</span>
                <span title="书架书本">📚 {books?.books.length ?? 0}</span>
              </div>
            )}
          </div>
        )}

        <nav className="menu">
          {menuGroups.map((g) => (
            <div key={g.label} className="menu-group">
              <div className="menu-group-label">{g.label}</div>
              {g.items.map((m) => (
                <button
                  key={m.id}
                  className={activeTab === m.id && view.t === "tab" ? "on" : ""}
                  onClick={() => goTab(m.id)}
                >
                  <span className="menu-icon">{m.icon}</span>
                  {m.label}
                </button>
              ))}
            </div>
          ))}
        </nav>

        <button className="mode-toggle" onClick={toggleKidMode} title="家长可以在这里切换：看全部菜单 / 回到小朋友菜单">
          {kidMode ? "👩 家长模式（看全部菜单）" : "🧒 小朋友模式（只留孩子的菜单）"}
        </button>
      </aside>
      )}

      {!showSidebar && !readingMode && (
        <button className="sidebar-reopen" onClick={toggleSidebar} title="展开左侧菜单" aria-label="展开左侧菜单">
          ☰ 菜单
        </button>
      )}

      <main className={"content" + (showSidebar ? "" : " content-wide") + (readingMode ? " content-reading" : "")}>
          <ErrorBoundary onReset={backToToday}>
        {view.t === "tab" && view.tab === "today" && (
          <HomeView
            today={today}
            loading={loading}
            error={error}
            kidMode={kidMode}
            onOpenItem={(itemId) => setView({ t: "item", itemId })}
            onBrowse={() => goTab("shelf")}
            onGrowth={() => goTab("logs")}
            onOpenBooks={() => goTab("shelf")}
            onSight={() => goTab("sight")}
            onToggle={(taskId, done) => void toggle(taskId, done)}
            onRetry={() => void loadToday()}
            onNavigate={goTab}
          />
        )}

        {view.t === "tab" && view.tab === "roadmap" && (
          <RoadmapView onNavigate={(tab, sub) => goTab(tab as Tab, sub)} />
        )}

        {view.t === "tab" && view.tab === "cartoon" && (
          <AnimationView initialSeries={view.sub} onOpenItem={(itemId) => setView({ t: "item", itemId })} />
        )}

        {view.t === "tab" && view.tab === "sight" && <SightView />}

        {view.t === "tab" && view.tab === "audio" && <MediaView kind="audio" initialCollection={view.sub} />}

        {view.t === "tab" && view.tab === "shelf" && (
          <ShelfView
            onBack={backToToday}
            onOpenItem={(itemId) => setView({ t: "item", itemId })}
            initialLevel={view.sub}
          />
        )}

        {view.t === "tab" && view.tab === "vault" && (
          <VaultView
            sub={view.sub}
            onOpenSeries={(id) => setView({ t: "tab", tab: "vault", sub: id })}
            onOpenCollection={(id) => setView({ t: "tab", tab: "vault", sub: "col:" + id })}
            onBack={() => setView({ t: "tab", tab: "vault" })}
          />
        )}

        {view.t === "tab" && view.tab === "materials" && (
          <MaterialsView initialKind={view.sub as "practice" | "guide" | "assessment" | undefined} />
        )}

        {view.t === "tab" && view.tab === "map" && <MapView initialTab={view.sub} />}

        {view.t === "tab" && view.tab === "logs" && view.sub === "placement" ? (
          <PlacementView onDone={backToToday} />
        ) : view.t === "tab" && view.tab === "logs" ? (
          <GrowthView onBack={backToToday} />
        ) : null}

        {view.t === "tab" && view.tab === "catalog" && <CatalogView />}

        {view.t === "tab" && view.tab === "phonics" && <PhonicsView />}

        {view.t === "tab" && view.tab === "settings" && <SettingsView />}

        {view.t === "item" && (
          <ItemView
            itemId={view.itemId}
            onBack={backToToday}
            onOpenItem={(id) => setView({ t: "item", itemId: id })}
            onReadingModeChange={setReadingMode}
          />
        )}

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
                </ErrorBoundary>
        </main>
    </div>
  );
}
