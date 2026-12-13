import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

/** 前端在 src/web，产物输出到根目录 dist，由 Node 服务统一托管 */
export default defineConfig({
  root: "src/web",
  plugins: [react()],
  build: {
    outDir: "../../dist",
    emptyOutDir: true,
  },
  server: {
    port: 5173,
    // 开发期把 API 与媒体请求转发给本地服务（8080）。
    // 注意必须带结尾斜杠：Vite 的代理是按前缀匹配的，
    // 写成 "/api" 会把前端模块 "/api.ts" 也一起转发走，导致页面白屏。
    proxy: {
      "/api/": "http://127.0.0.1:8080",
      "/media/": "http://127.0.0.1:8080",
      "/recordings/": "http://127.0.0.1:8080",
    },
  },
});
