/* 无浏览器冒烟测试：用最小 DOM 桩执行全部视图渲染与核心交互 */
const fs = require("fs");
const path = require("path");
const vm = require("vm");

/* ---------- 最小 DOM 桩 ---------- */
function makeEl(id) {
  return {
    id: id || "",
    innerHTML: "",
    textContent: "",
    value: "",
    style: {},
    classList: {
      _s: new Set(),
      add(c) { this._s.add(c); },
      remove(c) { this._s.delete(c); },
      toggle(c, on) {
        if (on === undefined) { this._s.has(c) ? this._s.delete(c) : this._s.add(c); }
        else { on ? this._s.add(c) : this._s.delete(c); }
      },
      contains(c) { return this._s.has(c); }
    },
    _attrs: {},
    _children: new Map(),
    _ls: {},
    setAttribute(k, v) { this._attrs[k] = String(v); },
    getAttribute(k) { return k in this._attrs ? this._attrs[k] : null; },
    addEventListener(type, fn) { (this._ls[type] = this._ls[type] || []).push(fn); },
    removeEventListener() { },
    _fire(type) {
      const ev = { target: this, type, preventDefault() { } };
      (this._ls[type] || []).forEach((f) => f(ev));
    },
    appendChild(c) { return c; },
    insertBefore(c) { return c; },
    removeChild() { },
    querySelector(sel) {
      if (sel && sel.charAt(0) === "#") {
        const id = sel.slice(1);
        if (!this._children.has(id)) this._children.set(id, makeEl(id));
        return this._children.get(id);
      }
      return null;
    },
    querySelectorAll() { return []; },
    closest() { return null; },
    focus() { },
    getContext() { return null; },
    get firstElementChild() { return null; },
    get parentNode() { return null; }
  };
}

const els = new Map();
function getEl(id) {
  if (!els.has(id)) els.set(id, makeEl(id));
  return els.get(id);
}

const viewStubs = ["today", "shelf", "catalog", "vault", "map", "phonics", "logs", "settings"].map((v) => {
  const e = makeEl("view-" + v);
  e.setAttribute("data-view", v);
  return e;
});
const navStubs = ["today", "shelf", "catalog", "vault", "map", "phonics", "logs", "settings"].map((v) => {
  const e = makeEl("nav-" + v);
  e.setAttribute("data-view", v);
  return e;
});

const storage = new Map();
const mainEl = makeEl("main");

/* ---------- 录音相关的最小浏览器 API 桩 ---------- */
class FakeMediaRecorder {
  constructor(stream, opts) {
    this.stream = stream;
    this.mimeType = (opts && opts.mimeType) || "audio/webm";
    this.state = "inactive";
    this.ondataavailable = null;
    this.onstop = null;
  }
  static isTypeSupported() { return true; }
  start() { this.state = "recording"; }
  stop() {
    this.state = "inactive";
    if (this.ondataavailable) this.ondataavailable({ data: { size: 1024 } });
    if (this.onstop) this.onstop();
  }
}
class FakeBlob {
  constructor(parts, opts) {
    this.parts = parts || [];
    this.type = (opts && opts.type) || "";
    this.size = 1024;
  }
}
class FakeFileReader {
  readAsDataURL() {
    const self = this;
    setTimeout(function () {
      self.result = "data:audio/webm;base64,QUJD";
      if (self.onload) self.onload();
    }, 0);
  }
}

const documentStub = {
  readyState: "complete",
  getElementById: getEl,
  querySelector(sel) {
    if (sel === ".main") return mainEl;
    if (sel.charAt(0) === "#") return getEl(sel.slice(1));
    return null;
  },
  querySelectorAll(sel) {
    if (sel === ".view") return viewStubs;
    if (sel === ".nav-item") return navStubs;
    return [];
  },
  createElement() { return makeEl(""); },
  addEventListener() { },
  body: { style: {}, appendChild() { } }
};

const ctx = {
  console,
  Date, Math, JSON, String, Number, Object, Array, RegExp, Set, Map, Error,
  isNaN, parseInt, parseFloat, Boolean,
  setTimeout, clearTimeout, setInterval, clearInterval,
  document: documentStub,
  window: {
    innerWidth: 1200, innerHeight: 800, devicePixelRatio: 1,
    scrollTo() { }, confirm() { return true; }, addEventListener() { },
    prompt() { return "https://example.com/my-ebook"; },
    MediaRecorder: FakeMediaRecorder
  },
  navigator: {
    mediaDevices: {
      getUserMedia: () => Promise.resolve({ getTracks: () => [{ stop() { } }] })
    }
  },
  MediaRecorder: FakeMediaRecorder,
  Blob: FakeBlob,
  FileReader: FakeFileReader,
  performance: { now: () => Date.now() },
  localStorage: {
    getItem: (k) => (storage.has(k) ? storage.get(k) : null),
    setItem: (k, v) => storage.set(k, v),
    removeItem: (k) => storage.delete(k)
  },
  requestAnimationFrame() { return 0; }
};
ctx.globalThis = ctx;
vm.createContext(ctx);

/* ---------- 加载（不含 boot，手动启动） ---------- */
const FILES = [
  "3-data.js", "4-logic.js", "5-core.js", "6-shared-actions.js",
  "7-view-today.js", "8-view-shelf.js", "9-view-map.js",
  "10-view-phonics.js", "11-view-logs.js", "12-view-settings.js", "12b-view-catalog.js", "12c-view-vault.js"
];
for (const f of FILES) {
  vm.runInContext(fs.readFileSync(path.join(__dirname, f), "utf8"), ctx, { filename: f });
}

let pass = 0, fail = 0;
const failures = [];
function ok(name, cond, extra) {
  if (cond) pass++;
  else { fail++; failures.push(name + (extra !== undefined ? "  →  " + extra : "")); }
}

const BAD = ["undefined", "NaN", "[object Object]", "Infinity"];

/* 标签配平检查：生成的 HTML 结构错会直接毁掉布局 */
const VOID = new Set(["br", "hr", "img", "input", "meta", "link", "source", "area", "base", "col", "embed", "param", "track", "wbr"]);
function tagBalance(html) {
  const stack = [];
  let bad = null;
  const re = /<(\/?)([a-zA-Z][\w-]*)([^>]*?)(\/?)>/g;
  let m;
  while ((m = re.exec(html))) {
    const closing = m[1] === "/";
    const name = m[2].toLowerCase();
    const selfClose = m[4] === "/";
    if (VOID.has(name) || selfClose) continue;
    if (closing) {
      if (stack.length && stack[stack.length - 1] === name) stack.pop();
      else if (!bad) bad = "意外的 </" + name + ">，此时栈顶是 " + (stack[stack.length - 1] || "空");
    } else {
      stack.push(name);
    }
  }
  if (!bad && stack.length) bad = "未闭合: " + stack.join(" > ");
  return bad;
}

function checkView(view, mustContain) {
  const el = getEl("view-" + view);
  let html = "";
  try {
    ctx.ELS.ui.view = view;
    ctx.ELS.render();
    html = el.innerHTML;
  } catch (e) {
    ok("渲染 " + view + " 不报错", false, e.message + " | " + (e.stack || "").split("\n")[1]);
    return;
  }
  ok("渲染 " + view + " 不报错", true);
  ok("渲染 " + view + " 有内容", html.length > 500, "长度 " + html.length + " | " + html.slice(0, 200));
  const tb = tagBalance(html);
  ok("渲染 " + view + " 标签配平", tb === null, tb);
  for (const b of BAD) {
    const i = html.indexOf(b);
    ok("渲染 " + view + " 不含 " + b, i < 0, i >= 0 ? html.slice(Math.max(0, i - 90), i + 40).replace(/\n/g, " ") : "");
  }
  for (const kw of mustContain) {
    ok("渲染 " + view + " 包含「" + kw + "」", html.indexOf(kw) >= 0, "长度 " + html.length);
  }
}

/* ---------- 启动 ---------- */
try {
  ctx.ELS.start();
  ok("ELS.start() 不报错", true);
} catch (e) {
  ok("ELS.start() 不报错", false, e.message + " | " + (e.stack || "").split("\n")[1]);
}

/* 空书架状态下，六个视图都要能渲染 */
checkView("today", ["今日任务", "今天读什么"]);
checkView("shelf", ["书架", "批量导入"]);
checkView("catalog", ["RAZ 平行书单", "我买了", "还没买"]);
checkView("vault", ["我的资料库", "导入资料清单"]);
checkView("map", ["RAZ 分级阶梯", "动画清单", "免费资源", "高频词", "家长锦囊"]);
checkView("phonics", ["自然拼读的关键是", "26 个字母音", "抽词卡"]);
checkView("logs", ["阅读明细", "录音档案"]);
checkView("settings", ["数据备份", "导出备份文件"]);

/* ---------- 加入数据后再渲染 ---------- */
const ELS = ctx.ELS;
const Logic = ctx.Logic;
const S = ELS.state;
S.settings.name = "朵朵";
S.books.push(
  { id: "bk1", title: "The Big Cat", author: "", level: "B", group: "RAZ", targetReads: 3, mastered: false, note: "", addedAt: Logic.todayKey() },
  { id: "bk2", title: "Pig Out", author: "", level: "C", group: "RAZ", targetReads: 3, mastered: false, note: "", addedAt: Logic.todayKey() },
  { id: "bk3", title: "Brown Bear", author: "Bill Martin", level: "lv1", group: "经典", targetReads: 3, mastered: false, note: "", addedAt: Logic.todayKey() }
);
const T = Logic.todayKey();
S.logs.push({ id: "lg0", date: Logic.addDaysKey(T, -3), bookId: "bk2", title: "Pig Out", level: "C", kind: "read", minutes: 10 });

checkView("today", ["今日任务", "The Big Cat", "最近 7 天", "家长锦囊"]);
checkView("shelf", ["The Big Cat", "读一遍", "下次复习"]);
checkView("logs", ["阅读明细", "Pig Out"]);
checkView("settings", ["书架 3 本"]);

/* ---------- 交互动作 ---------- */
function fakeEl(attrs) {
  return { getAttribute: (k) => (k in attrs ? String(attrs[k]) : null) };
}

function runAct(name, attrs, label) {
  try {
    const fn = ELS.actions[name];
    if (!fn) { ok("动作 " + name + " 已注册", false); return null; }
    const r = fn(fakeEl(attrs || {}));
    ok("动作 " + label + " 不报错", true);
    return r;
  } catch (e) {
    ok("动作 " + label + " 不报错", false, e.message + " | " + (e.stack || "").split("\n")[1]);
    return null;
  }
}

/* 1. 勾选 / 取消任务 */
runAct("task", { "data-id": "listen" }, "勾选任务");
ok("任务被记录为完成", Logic.taskDoneCount(S, T) === 1, Logic.taskDoneCount(S, T));
ok("完成后有星星", Logic.starsOfDay(S, T) >= 1, Logic.starsOfDay(S, T));
runAct("task", { "data-id": "listen" }, "取消任务");
ok("任务可以取消", Logic.taskDoneCount(S, T) === 0);

/* 2. 记录朗读 */
runAct("logRead", { "data-id": "bk1" }, "记录朗读");
ok("朗读记录已写入", Logic.readCountOf(S, "bk1") === 1, Logic.readCountOf(S, "bk1"));
ok("朗读自动勾上任务", (S.days[T].done || {}).read === true);
runAct("logRead", { "data-id": "bk1" }, "第二次朗读");
runAct("logRead", { "data-id": "bk1" }, "第三次朗读");
ok("三次朗读计数正确", Logic.readCountOf(S, "bk1") === 3, Logic.readCountOf(S, "bk1"));

/* 3. 听读 */
runAct("listenBook", { "data-id": "bk2" }, "记录听读");
ok("听读不计入朗读遍数", Logic.readCountOf(S, "bk2") === 1, Logic.readCountOf(S, "bk2"));

/* 4. 标记掌握 */
runAct("toggleMastered", { "data-id": "bk1" }, "标记掌握");
ok("书本已标记掌握", ELS.findBook("bk1").mastered === true);

/* 5. 书架筛选 */
runAct("shelfFilter", { "data-filter": "mastered" }, "筛选已掌握");
ok("筛选状态已保存", ELS.ui.shelfFilter === "mastered", ELS.ui.shelfFilter);
checkView("shelf", ["The Big Cat"]);
runAct("shelfFilter", { "data-filter": "all" }, "恢复全部筛选");

/* 6. 资源地图各标签页 */
runAct("mapTab", { "data-tab": "video" }, "切到动画清单");
checkView("map", ["听力进阶路线", "小猪佩奇", "路线图", "Wow English"]);
runAct("videoLv", { "data-lv": "2" }, "筛选 L2 动画");
checkView("map", ["Peppa Pig"]);
ok("L2 筛选后不显示 L5 内容", getEl("view-map").innerHTML.indexOf("原版动画电影") < 0);
runAct("videoLv", { "data-lv": "all" }, "动画恢复全部");
ok("恢复后重新出现 L5 内容", getEl("view-map").innerHTML.indexOf("原版动画电影") >= 0);

runAct("mapTab", { "data-tab": "audio" }, "切到音频清单");
checkView("map", ["音频清单", "裸听", "青蛙与蟾蜍", "先看，再听"]);
runAct("audioLv", { "data-lv": "4" }, "筛选 L4 音频");
checkView("map", ["Dragon Masters"]);
ok("L4 音频筛选后不含 L1 内容", getEl("view-map").innerHTML.indexOf("Super Simple Songs 儿歌音频") < 0);
runAct("audioLv", { "data-lv": "all" }, "音频恢复全部");

runAct("mapTab", { "data-tab": "ebook" }, "切到电子资源");
checkView("map", ["图书电子资源", "Oxford Owl", "Project Gutenberg", "有免费在线全文"]);
ok("电子资源渠道齐全", ctx.DATA.ebookChannels.length === 7, ctx.DATA.ebookChannels.length);
ok("有 14 套可免费在线阅读",
  ctx.DATA.parallel.filter((it) => ctx.ebookStatus(it.id) === "online").length === 14,
  ctx.DATA.parallel.filter((it) => ctx.ebookStatus(it.id) === "online").length);

runAct("mapTab", { "data-tab": "sites" }, "切到免费资源");
checkView("map", ["Unite for Literacy", "Oxford Owl"]);
runAct("mapTab", { "data-tab": "sight" }, "切到高频词");
checkView("map", ["Pre-Primer", "92"]);
runAct("mapTab", { "data-tab": "tips" }, "切到家长锦囊");
checkView("map", ["重复阅读比读新书更重要"]);
runAct("mapTab", { "data-tab": "raz" }, "切回 RAZ 阶梯");

/* 7. 选级别 / 设级别 */
runAct("pickLevel", { "data-level": "E" }, "选中 E 级");
checkView("map", ["RAZ E 级"]);
runAct("setLevel", { "data-kind": "level", "data-level": "E" }, "设为当前级别");
ok("当前级别已更新", S.settings.level === "E", S.settings.level);
runAct("setLevel", { "data-kind": "targetLevel", "data-level": "J" }, "设为目标级别");
ok("目标级别已更新", S.settings.targetLevel === "J", S.settings.targetLevel);

/* 8. 拼读 */
runAct("toggleStage", { "data-stage": "s2" }, "展开拼读阶段");
checkView("phonics", ["短元音 CVC 拼读", "cat"]);
runAct("toggleStageDone", { "data-stage": "s1" }, "标记阶段完成");
ok("阶段 s1 已完成", Logic.phonicsStageState(S, "s1").done === true);
ok("阶段进度 = 1", Logic.phonicsStats(S).stagesDone === 1, Logic.phonicsStats(S).stagesDone);

runAct("toggleWord", { "data-word": "cat", "data-bucket": "phonicsWords" }, "标记词卡");
ok("词卡已标记", !!S.phonicsWords["cat"]);
runAct("toggleWord", { "data-word": "cat", "data-bucket": "phonicsWords" }, "取消词卡标记");
ok("词卡可取消", !S.phonicsWords["cat"]);

/* 9. 日历翻页 */
const m0 = ELS.ui.calM;
runAct("calNext", {}, "下个月");
ok("日历月份前进", ELS.ui.calM === (m0 + 1) % 12, ELS.ui.calM);
runAct("calPrev", {}, "上个月");
ok("日历月份回到原处", ELS.ui.calM === m0, ELS.ui.calM);
checkView("logs", ["本月朗读"]);

/* 10. 设置保存 */
getEl("stName").value = "朵朵";
getEl("stLevel").value = "F";
getEl("stTarget").value = "K";
getEl("stMin").value = "25";
getEl("stPerBook").value = "8";
runAct("saveSettings", {}, "保存设置");
ok("称呼已保存", S.settings.name === "朵朵", S.settings.name);
ok("级别已保存", S.settings.level === "F", S.settings.level);
ok("目标已保存", S.settings.targetLevel === "K", S.settings.targetLevel);
ok("时长已保存", S.settings.dailyMinutes === 25, S.settings.dailyMinutes);
ok("每本时长已保存", S.settings.minPerBook === 8, S.settings.minPerBook);

/* 11. 头像 */
runAct("pickAvatar", { "data-avatar": "🦊" }, "换头像");
ok("头像已更新", S.settings.avatar === "🦊", S.settings.avatar);
ok("头像已写入界面", getEl("kidAvatar").textContent === "🦊", getEl("kidAvatar").textContent);

/* 12. 快捷记一笔 */
runAct("quickLog", {}, "打开快速记一笔");

/* 12b. 经典书单：标记已买 → 加入书架 → 按级全选 */
const PAR = ctx.DATA.parallel;
const firstItem = PAR[0];

runAct("catalogFilter", { "data-filter": "todo" }, "书单筛选「还没买」");
checkView("catalog", ["还没买"]);
runAct("catalogFilter", { "data-filter": "all" }, "书单恢复全部");

runAct("toggleBought", { "data-id": firstItem.id }, "标记已买");
ok("已买状态写入", !!(S.checklist && S.checklist[firstItem.id]));
runAct("catalogFilter", { "data-filter": "bought" }, "书单筛选「已买」");
checkView("catalog", [firstItem.cn]);
runAct("toggleBought", { "data-id": firstItem.id }, "取消已买");
ok("已买状态可取消", !(S.checklist && S.checklist[firstItem.id]));
runAct("catalogFilter", { "data-filter": "all" }, "书单恢复全部");

runAct("toggleBought", { "data-id": firstItem.id }, "再次标记已买");
runAct("addCatalogToShelf", { "data-id": firstItem.id }, "加入书架");
ok("书单的书已进入书架", S.books.some((b) => b.catalogId === firstItem.id));
ok("加入书架后仍保持已买", !!S.checklist[firstItem.id]);
ok("书架里的书带上了书单来源", (S.books.find((b) => b.catalogId === firstItem.id) || {}).group === "平行书单");

runAct("buyLevel", { "data-lv": firstItem.lv, "data-n": "5" }, "本级全部标记已买");
ok("本级全部标记成功",
  PAR.filter((p) => p.lv === firstItem.lv).every((p) => S.checklist[p.id]),
  PAR.filter((p) => p.lv === firstItem.lv).filter((p) => !S.checklist[p.id]).map((p) => p.cn));

checkView("catalog", ["本级已备齐"]);

/* 12c. 电子资源标记 */
runAct("catalogFilter", { "data-filter": "online" }, "书单筛选「可在线阅读」");
checkView("catalog", ["在线可读", "女巫温妮"]);
ok("筛选后只剩可在线阅读的书",
  getEl("view-catalog").innerHTML.indexOf("饼干狗") < 0);
runAct("catalogFilter", { "data-filter": "all" }, "书单恢复全部");

runAct("setEbookLink", { "data-id": "frog-toad" }, "保存我的电子版链接");
ok("自定义链接已保存", S.ebookLinks["frog-toad"] === "https://example.com/my-ebook", S.ebookLinks["frog-toad"]);

runAct("mapTab", { "data-tab": "ebook" }, "回到电子资源");
checkView("map", ["★ 我的电子版", "打开我的电子版"]);
runAct("mapTab", { "data-tab": "raz" }, "离开电子资源");

/* 12d. 资料库：导入 → 自动分类 → 覆盖率分析 */
const vItems = ctx.Logic.parseResourceList([
  "D:\\英语资料\\RAZ-aa\\At the Park.pdf",
  "D:\\英语资料\\RAZ-aa\\At the Park.mp3",
  "D:\\英语资料\\RAZ-C\\Pig Out.pdf",
  "D:\\英语资料\\小猪佩奇 英文版\\S1-01 Muddy Puddles.mp4",
  "D:\\英语资料\\牛津树L6-05 The Laughing Princess.mp3",
  "D:\\英语资料\\自然拼读\\Alphablocks S1.mp4"
].join("\n"));
ok("解析出 6 个资料", vItems.length === 6, vItems.length);

const vres = ctx.vaultImport(vItems, true);
ok("导入成功", vres.added === 6, vres.added);
ok("资料已写入状态", ctx.Logic.vaultItems(ELS.state).length === 6);

checkView("vault", ["资料总数", "RAZ 级别覆盖", "这些资料怎么用起来", "经典书单匹配"]);
ok("资料库页面显示 RAZ 覆盖 2 级",
  getEl("view-vault").innerHTML.indexOf("RAZ 级别覆盖") >= 0);

const van = ctx.Logic.vaultAnalysis(ELS.state);
ok("分析：RAZ 覆盖 2 级", van.razCovered === 2, van.razCovered);
ok("分析：书单命中牛津树 L6", van.catalog.hit.some((i) => i.id === "ort-6"));
ok("分析：动画命中小猪佩奇", van.videos.hit.some((v) => v.name.indexOf("小猪佩奇") >= 0));

runAct("vaultCat", { "data-cat": "raz" }, "资料库按 RAZ 筛选");
checkView("vault", ["资料明细"]);
ok("分类筛选生效（RAZ 只有 3 条）",
  getEl("view-vault").innerHTML.indexOf("共 3 个文件") >= 0,
  getEl("view-vault").innerHTML.match(/共 \d+ 个文件/));
runAct("vaultCat", { "data-cat": "all" }, "资料库恢复全部");

/* 13. 数据落盘 */
ELS.save();

function wait(ms) { return new Promise((r) => setTimeout(r, ms)); }

/* 14. 录音流程回归测试
 * 对应缺陷：点「开始录音」后按钮被 disabled 锁死，找不到地方停止录音。 */
async function recorderTest() {
  ELS.openRecorder({ label: "回归测试", text: "cat" });

  const card = getEl("modalCard");
  const btn = card.querySelector("#recBtn");
  const timerEl = card.querySelector("#recTimer");
  ok("录音弹窗渲染出按钮", !!btn);
  ok("录音弹窗渲染出计时器", !!timerEl);
  ok("弹窗 HTML 里有「开始录音」", card.innerHTML.indexOf("开始录音") >= 0);
  ok("弹窗 HTML 里有计时器容器", card.innerHTML.indexOf('id="recTimer"') >= 0);
  ok("初始状态按钮没有被禁用", btn.disabled !== true, String(btn.disabled));

  /* 第一次点击 → 应该进入录音状态，按钮变成「停止」且仍可点击 */
  btn._fire("click");
  await wait(50);
  ok("录音开始后按钮没有被禁用", btn.disabled === false, String(btn.disabled));
  ok("录音开始后按钮文字变成「停止」", /停止/.test(btn.textContent), btn.textContent);
  ok("录音开始后按钮是危险色（醒目）", /btn-danger/.test(btn.className), btn.className);
  ok("录音开始后计时器在走", /^\d+:\d\d$/.test(timerEl.textContent), timerEl.textContent);

  /* 第二次点击（同一个按钮）→ 应该停止并保存 */
  const before = (S.recs || []).length;
  btn._fire("click");
  await wait(120);
  ok("点同一个按钮就停止并保存了录音", (S.recs || []).length === before + 1, (S.recs || []).length);
  ok("保存的是音频 data URL", /^data:audio\//.test(String(S.recs[0].data)), String(S.recs[0].data).slice(0, 24));
  ok("录音完成自动勾上跟读任务", (S.days[Logic.todayKey()].done || {}).speak === true);
  ok("停止后按钮恢复可用", btn.disabled === false, String(btn.disabled));
  ok("停止后提示再录一遍", /再录/.test(btn.textContent), btn.textContent);
  ok("停止后计时器清空", timerEl.textContent === "", timerEl.textContent);

  ELS.closeModal();
  await wait(300);
}

/* 15. 隐私边界：还没授权就关掉弹窗，之后再"允许"，也不能偷偷录音 */
async function recorderCancelTest() {
  let resolveGetUser = null;
  const stopped = [];
  ctx.navigator.mediaDevices.getUserMedia = () => new Promise((res) => { resolveGetUser = res; });

  ELS.openRecorder({ label: "取消测试", text: "dog" });
  const card = getEl("modalCard");
  const btn = card.querySelector("#recBtn");

  btn._fire("click");        // 点击后进入"等待授权"状态
  await wait(30);
  ELS.closeModal();          // 用户没理会权限弹窗，直接关掉
  await wait(30);
  resolveGetUser({ getTracks: () => [{ stop() { stopped.push(1); } }] }); // 之后才点"允许"
  await wait(60);

  ok("关窗后才授权：麦克风被立即释放", stopped.length === 1, stopped.length);
  ok("关窗后才授权：不会静默开始录音", ELS.recState().recording === false);
  await wait(250);
}

(async () => {
  await wait(200);

  ok("localStorage 已写入", storage.has("els_v1"));
  const raw = storage.get("els_v1");
  ok("写入内容可解析", (() => {
    try { JSON.parse(raw); return true; } catch (e) { return false; }
  })());

  const back = JSON.parse(raw);
  ok("落盘数据通过校验", Logic.validateImport(back).ok === true, Logic.validateImport(back).msg);
  ok("落盘后书籍数一致", back.books.length === 4, back.books.length);
  ok("落盘后记录数一致", back.logs.length === 5, back.logs.length);
  ok("落盘后设置保留", back.settings.name === "朵朵" && back.settings.avatar === "🦊");
  ok("落盘后已买标记保留", Object.keys(back.checklist || {}).length >= 5, Object.keys(back.checklist || {}).length);
  ok("落盘后书单来源保留", back.books.some((b) => !!b.catalogId));
  ok("落盘后我的电子版链接保留", (back.ebookLinks || {})["frog-toad"] === "https://example.com/my-ebook");
  ok("落盘后资料库保留", (back.vault && back.vault.items || []).length === 6, ((back.vault || {}).items || []).length);

  await recorderTest();
  await recorderCancelTest();

  console.log("");
  console.log("通过: " + pass + "   失败: " + fail);
  if (fail) {
    console.log("\n失败项：");
    failures.forEach((f) => console.log("  ✗ " + f));
    process.exitCode = 1;
  } else {
    console.log("全部冒烟断言通过 ✓");
  }
})();
