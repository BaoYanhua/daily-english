import { useCallback, useEffect, useState } from "react";
import { api, getPassword, setPassword } from "./api.ts";
import type { TodayPayload } from "./api.ts";
import HomeView from "./views/HomeView.tsx";
import ShelfView from "./views/ShelfView.tsx";
import VaultView from "./views/VaultView.tsx";
import GrowthView from "./views/GrowthView.tsx";
import ItemView from "./views/ItemView.tsx";

type Tab = "today" | "shelf" | "vault" | "growth";
type View = { t: "tab"; tab: Tab } | { t: "item"; itemId: string };

const TABS: Array<{ id: Tab; label: string }> = [
  { id: "today", label: "今日任务" },
  { id: "shelf", label: "我的书架" },
  { id: "vault", label: "资料库" },
  { id: "growth", label: "记录统计" },
];

/** 极简 hash 路由：刷新不会回首页，也能直接分享某个页面 */
function parseHash(): View {
  const h = location.hash.replace(/^#\/?/, "");
  if (h.startsWith("item/")) return { t: "item", itemId: decodeURIComponent(h.slice(5)) };
  const tab = TABS.find((t) => t.id === h);
  return { t: "tab", tab: tab ? tab.id : "today" };
}

function hashOf(v: View): string {
  return v.t === "item" ? "#/item/" + encodeURIComponent(v.itemId) : "#/" + v.tab;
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

  useEffect(() => {
    void loadToday();
  }, [loadToday]);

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
    },
    [loadToday]
  );

  const backToToday = useCallback(() => {
    setView({ t: "tab", tab: "today" });
    void loadToday();
  }, [loadToday]);

  const activeTab = view.t === "tab" ? view.tab : "today";

  return (
    <div className="app">
      <nav className="nav">
        {TABS.map((t) => (
          <button key={t.id} className={activeTab === t.id ? "on" : ""} onClick={() => goTab(t.id)}>
            {t.label}
          </button>
        ))}
      </nav>

      {view.t === "tab" && view.tab === "today" && (
        <HomeView
          today={today}
          loading={loading}
          error={error}
          onOpenItem={(itemId) => setView({ t: "item", itemId })}
          onBrowse={() => goTab("shelf")}
          onGrowth={() => goTab("growth")}
          onToggle={(taskId, done) => void toggle(taskId, done)}
          onRetry={() => void loadToday()}
        />
      )}

      {view.t === "tab" && view.tab === "shelf" && (
        <ShelfView onOpenItem={(itemId) => setView({ t: "item", itemId })} onBack={backToToday} />
      )}

      {view.t === "tab" && view.tab === "vault" && <VaultView onBack={backToToday} />}

      {view.t === "tab" && view.tab === "growth" && <GrowthView onBack={backToToday} />}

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
    </div>
  );
}
