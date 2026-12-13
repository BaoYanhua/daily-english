import { createRoot } from "react-dom/client";
import "./styles.css";

/**
 * 启动失败时把原因显示出来，而不是白屏。
 * 白屏最难排查：用户看不到任何线索，只能猜。
 */
function showFatal(msg: string): void {
  const el = document.getElementById("root");
  if (!el) return;
  const safe = msg.replace(/[<>&]/g, (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;" }[c] as string));
  el.innerHTML =
    '<div style="font-family:system-ui,sans-serif;padding:28px;max-width:760px;margin:0 auto">' +
    '<h2 style="color:#dc2626;font-size:18px">页面启动失败</h2>' +
    '<pre style="background:#fdecea;border:1px solid #f5c6c2;border-radius:10px;padding:14px;' +
    'white-space:pre-wrap;word-break:break-word;font-size:13px;line-height:1.6">' +
    safe +
    "</pre>" +
    '<p style="color:#666;font-size:13px">打开浏览器控制台可以看到完整堆栈。</p>' +
    "</div>";
}

// 只处理脚本错误；资源加载失败（图片/音频 404）不当作致命错误
window.addEventListener("error", (e) => {
  if (e instanceof ErrorEvent) showFatal(String(e.error ?? e.message));
});
window.addEventListener("unhandledrejection", (e) => showFatal(String(e.reason)));

const el = document.getElementById("root");
if (!el) throw new Error("#root not found");

// 用动态 import，这样 App 模块本身加载失败也能被接住并显示原因
import("./App.tsx")
  .then(({ default: App }) => createRoot(el).render(<App />))
  .catch((e) => showFatal("模块加载失败：" + String(e)));
