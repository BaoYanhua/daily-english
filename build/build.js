/* 构建：把分片拼成一个自包含的 HTML 文件，并抽出 JS 做语法校验 */
const fs = require("fs");
const path = require("path");

const BUILD = __dirname;
const OUT_DIR = path.join(BUILD, "..", "英语学习中心");
const ORDER = [
  "1-head.html",
  "2-body.html",
  "3-data.js",
  "4-logic.js",
  "5-core.js",
  "6-shared-actions.js",
  "7-view-today.js",
  "8-view-shelf.js",
  "9-view-map.js",
  "10-view-phonics.js",
  "11-view-logs.js",
  "12-view-settings.js",
  "12b-view-catalog.js",
  "12c-view-vault.js",
  "13-boot.js",
  "14-tail.html"
];

const parts = ORDER.map((f) => {
  const p = path.join(BUILD, f);
  if (!fs.existsSync(p)) throw new Error("缺少构建分片: " + f);
  return fs.readFileSync(p, "utf8");
});

const html = parts.join("\n");

if (!fs.existsSync(OUT_DIR)) fs.mkdirSync(OUT_DIR, { recursive: true });
fs.writeFileSync(path.join(OUT_DIR, "index.html"), html, "utf8");

/* 抽出 <script> ... </script> 之间的 JS，单独写一份用于 node --check */
const m = html.match(/<script>([\s\S]*)<\/script>/);
if (!m) throw new Error("没有找到 script 块");
fs.writeFileSync(path.join(BUILD, "_bundle-check.js"), m[1], "utf8");

console.log("输出: " + path.join(OUT_DIR, "index.html"));
console.log("大小: " + (Buffer.byteLength(html, "utf8") / 1024).toFixed(1) + " KB");
console.log("行数: " + html.split("\n").length);
