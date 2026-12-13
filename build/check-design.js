/* 校验设计图 HTML：标签配平、无外部依赖、必备锚点齐全 */
const fs = require("fs");

const file = process.argv[2];
const html = fs.readFileSync(file, "utf8");

const VOID = new Set(["br", "hr", "img", "input", "meta", "link", "source", "area", "base", "col", "embed", "param", "track", "wbr"]);
const stack = [];
const errors = [];
const re = /<(\/?)([a-zA-Z][\w-]*)([^>]*?)(\/?)>/g;
let m;
while ((m = re.exec(html))) {
  const closing = m[1] === "/";
  const name = m[2].toLowerCase();
  const selfClose = m[4] === "/";
  if (VOID.has(name) || selfClose) continue;
  if (closing) {
    if (stack.length && stack[stack.length - 1] === name) stack.pop();
    else errors.push("意外的 </" + name + ">，栈顶是 " + (stack[stack.length - 1] || "空"));
  } else {
    stack.push(name);
  }
}
if (stack.length) errors.push("未闭合: " + stack.join(" > "));

console.log("标签配平: " + (errors.length ? "✗" : "✓"));
errors.slice(0, 8).forEach((e) => console.log("  " + e));

/* 外部依赖 */
const ext = html.match(/(src|href)\s*=\s*["'](https?:|\/\/)/gi) || [];
console.log("外部资源引用: " + (ext.length ? "✗ " + ext.length + " 处" : "✓ 无（完全自包含）"));

/* 锚点 */
["arch", "sitemap", "data", "flow", "modules", "roadmap"].forEach((id) => {
  const has = html.indexOf('id="' + id + '"') >= 0 && html.indexOf('href="#' + id + '"') >= 0;
  console.log("锚点 #" + id + ": " + (has ? "✓" : "✗"));
});

/* 关键内容抽查 */
["分层架构", "视图拓扑", "数据表模型", "交互的数据闭环", "模块清单", "改造路线"].forEach((k) => {
  console.log("包含「" + k + "」: " + (html.indexOf(k) >= 0 ? "✓" : "✗"));
});

console.log("大小: " + (Buffer.byteLength(html, "utf8") / 1024).toFixed(1) + " KB，行数: " + html.split("\n").length);
if (errors.length) process.exitCode = 1;
