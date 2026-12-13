import { useCallback, useEffect, useState } from "react";
import { api, getPassword, setPassword } from "./api.ts";
import type { TodayPayload } from "./api.ts";
import HomeView from "./views/HomeView.tsx";
import ShelfView from "./views/ShelfView.tsx";
import GrowthView from "./views/GrowthView.tsx";
import ItemView from "./views/ItemView.tsx";

type View = { t: "home" } | { t: "shelf" } | { t: "growth" } | { t: "item"; itemId: string };

export default function App() {
  const [view, setView] = useState<View>({ t: "home" });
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
      const msg = (e as Error).message;
      setError(msg);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadToday();
  }, [loadToday]);

  // 标题里带上孩子名字，浏览器标签页一眼能认出来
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

  const backToHome = useCallback(() => {
    setView({ t: "home" });
    void loadToday();
  }, [loadToday]);

  return (
    <div className="app">
      {view.t === "home" && (
        <HomeView
          today={today}
          loading={loading}
          error={error}
          onOpenItem={(itemId) => setView({ t: "item", itemId })}
          onBrowse={() => setView({ t: "shelf" })}
          onGrowth={() => setView({ t: "growth" })}
          onToggle={(taskId, done) => void toggle(taskId, done)}
          onRetry={() => void loadToday()}
        />
      )}

      {view.t === "shelf" && (
        <ShelfView onOpenItem={(itemId) => setView({ t: "item", itemId })} onBack={backToHome} />
      )}

      {view.t === "growth" && <GrowthView onBack={backToHome} />}

      {view.t === "item" && <ItemView itemId={view.itemId} onBack={backToHome} />}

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
