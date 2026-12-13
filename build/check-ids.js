/* 检查：JS 里引用的元素 id 是否在静态 HTML 或模板字符串中真的有定义 */
const fs = require("fs");

const js = fs.readFileSync("_bundle-check.js", "utf8");
const body = fs.readFileSync("2-body.html", "utf8");
const all = js + "\n" + body;

const defined = new Set();
let m;
const reId = /id="([A-Za-z][\w-]*)"/g;
while ((m = reId.exec(all))) defined.add(m[1]);

const refs = new Set();
const reRef = /getElementById\("([A-Za-z][\w-]*)"\)/g;
while ((m = reRef.exec(js))) refs.add(m[1]);
const reRef2 = /\$\("#([A-Za-z][\w-]*)"\)/g;
while ((m = reRef2.exec(js))) refs.add(m[1]);

const missing = [...refs].filter((r) => !defined.has(r));
console.log("引用的 id 数量: " + refs.size + "   定义的 id 数量: " + defined.size);
if (missing.length) {
  console.log("缺失的 id: " + missing.join(", "));
  process.exitCode = 1;
} else {
  console.log("全部 id 都有对应元素 ✓");
}

/* 再检查一下事件动作：所有 data-act 都能找到处理函数 */
const acts = new Set();
const reAct = /data-act="([A-Za-z][\w-]*)"/g;
while ((m = reAct.exec(all))) acts.add(m[1]);
const handlers = new Set();
const reH = /ELS\.act\("([A-Za-z][\w-]*)"/g;
while ((m = reH.exec(js))) handlers.add(m[1]);
handlers.add("closeModal");
const noHandler = [...acts].filter((a) => !handlers.has(a));
console.log("");
console.log("data-act 动作数量: " + acts.size + "   已注册处理函数: " + handlers.size);
if (noHandler.length) {
  console.log("没有处理函数的动作: " + noHandler.join(", "));
  process.exitCode = 1;
} else {
  console.log("全部动作都有处理函数 ✓");
}
