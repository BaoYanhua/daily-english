/* Node 单元测试：加载 data.js + logic.js，对纯逻辑做断言 */
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const ctx = { console, Date, Math, JSON, String, Number, Object, Array, RegExp, isNaN, parseInt, parseFloat, setTimeout };
vm.createContext(ctx);
for (const f of ["3-data.js", "4-logic.js"]) {
  vm.runInContext(fs.readFileSync(path.join(__dirname, f), "utf8"), ctx, { filename: f });
}

const { DATA, Logic } = ctx;
let pass = 0, fail = 0;
const failures = [];

function ok(name, cond, extra) {
  if (cond) { pass++; }
  else { fail++; failures.push(name + (extra !== undefined ? "  →  实际: " + JSON.stringify(extra) : "")); }
}
function eq(name, actual, expected) {
  const a = JSON.stringify(actual), e = JSON.stringify(expected);
  ok(name, a === e, actual);
}

const T = Logic.todayKey();

function emptyState() {
  return {
    settings: { name: "测试", level: "B", targetLevel: "G", dailyMinutes: 20 },
    books: [], logs: [], days: {}, phonics: {}, phonicsWords: {}, sight: {}, recs: [], meta: {}
  };
}

/* ---------- 1. 日期工具 ---------- */
ok("todayKey 格式", /^\d{4}-\d{2}-\d{2}$/.test(T), T);
eq("addDaysKey 前进一天", Logic.addDaysKey("2026-12-31", 1), "2027-01-01");
eq("addDaysKey 后退一天", Logic.addDaysKey("2026-03-01", -1), "2026-02-28");
eq("addDaysKey 闰年", Logic.addDaysKey("2024-02-28", 1), "2024-02-29");
eq("diffDays", Logic.diffDays("2026-01-01", "2026-01-31"), 30);
eq("diffDays 负数", Logic.diffDays("2026-01-31", "2026-01-01"), -30);
eq("weekdayCN", Logic.weekdayCN("2026-12-09"), "周三");

/* ---------- 2. RAZ 数据完整性 ---------- */
eq("RAZ 共 29 级", DATA.raz.length, 29);
eq("RAZ 首级", DATA.raz[0].c, "aa");
eq("RAZ 末级", DATA.raz[DATA.raz.length - 1].c, "Z2");
eq("razIndex aa", Logic.razIndex("aa"), 0);
eq("razIndex Z2", Logic.razIndex("Z2"), 28);
eq("razIndex 大小写不敏感", Logic.razIndex("b"), 2);
eq("razIndex 不存在", Logic.razIndex("QQ"), -1);
const codes = DATA.raz.map(r => r.c);
ok("RAZ 级别无重复", new Set(codes).size === codes.length, codes);

/* ---------- 3. 级别归一化 ---------- */
eq("normalize b", Logic.normalizeLevel("b"), "B");
eq("normalize RAZ C", Logic.normalizeLevel("RAZ C"), "C");
eq("normalize aa", Logic.normalizeLevel("aa"), "aa");
eq("normalize AA", Logic.normalizeLevel("AA"), "aa");
eq("normalize 数字1", Logic.normalizeLevel("1"), "lv1");
eq("normalize lv3", Logic.normalizeLevel("lv3"), "lv3");
eq("normalize 空", Logic.normalizeLevel(""), "");

/* ---------- 4. 批量导入解析 ---------- */
const bulk = Logic.parseBulk([
  "Brown Bear | 1",
  "B | The Cat in the Hat",
  "Some Book Without Level",
  "- 带列表符号的书",
  "1. 有序号的书",
  "10 Little Rubber Ducks",
  "C | 中文书名也行",
  "",
  "   "
].join("\n"), "B");
eq("批量导入条数", bulk.length, 7);
eq("批量导入 书名|难度", bulk[0], { title: "Brown Bear", level: "lv1" });
eq("批量导入 难度|书名", bulk[1], { title: "The Cat in the Hat", level: "B" });
eq("批量导入 默认级别", bulk[2], { title: "Some Book Without Level", level: "B" });
eq("批量导入 去列表符号", bulk[3].title, "带列表符号的书");
eq("批量导入 去序号", bulk[4].title, "有序号的书");
eq("批量导入 保留数字开头书名", bulk[5].title, "10 Little Rubber Ducks");
eq("批量导入 中文书名", bulk[6].title, "中文书名也行");

/* ---------- 5. 任务与星星 ---------- */
let s = emptyState();
eq("全部任务未做", Logic.taskDoneCount(s, T), 0);
DATA.taskTemplates.forEach(t => {
  s.days[T] = s.days[T] || { done: {} };
  s.days[T].done[t.id] = true;
});
eq("6 个任务全做", Logic.taskDoneCount(s, T), 6);
ok("全勤判定", Logic.allTasksDone(s, T));
eq("全勤当天 8 星（6+2 奖励）", Logic.starsOfDay(s, T), 8);
eq("全勤比例", Logic.doneRatio(s, T), { done: 6, total: 6, pct: 100 });

/* 加一次朗读 → +1 星 */
s.logs.push({ id: "l1", date: T, bookId: "b1", title: "Book", kind: "read", minutes: 10 });
eq("朗读额外加 1 星", Logic.starsOfDay(s, T), 9);
eq("总星星数", Logic.totalStars(s), 9);
eq("当天分钟", Logic.minutesOfDay(s, T), 10);
eq("当天有活动", Logic.hasActivity(s, T), true);

/* ---------- 6. 连续打卡 ---------- */
s = emptyState();
[T, Logic.addDaysKey(T, -1), Logic.addDaysKey(T, -2)].forEach(k => {
  s.days[k] = { done: { listen: true } };
});
eq("连续 3 天", Logic.streak(s, T), 3);
delete s.days[T];
eq("今天没打卡仍算昨天连击 2 天", Logic.streak(s, T), 2);
eq("断档后归零", Logic.streak(s, "2030-01-01"), 0);

/* ---------- 7. 间隔复习 ---------- */
s = emptyState();
s.books.push({ id: "b1", title: "Book One", level: "B", group: "RAZ", mastered: false, targetReads: 3 });
eq("没读过 → 无复习日", Logic.nextReviewOf(s, s.books[0]), null);
eq("没读过 → 状态 new", Logic.bookStatus(s, s.books[0], T), "new");

s.logs.push({ id: "l1", date: T, bookId: "b1", kind: "read", minutes: 8 });
eq("读 1 次 → 复习日在 +1 天", Logic.nextReviewOf(s, s.books[0]), Logic.addDaysKey(T, 1));
eq("当天不该复习", Logic.isReviewDue(s, s.books[0], T), false);
eq("次日该复习", Logic.isReviewDue(s, s.books[0], Logic.addDaysKey(T, 1)), true);
eq("状态是 learning", Logic.bookStatus(s, s.books[0], T), "learning");
eq("次日状态变 due", Logic.bookStatus(s, s.books[0], Logic.addDaysKey(T, 1)), "due");

s.books[0].mastered = true;
eq("标记掌握后不再复习", Logic.isReviewDue(s, s.books[0], Logic.addDaysKey(T, 30)), false);
eq("掌握状态", Logic.bookStatus(s, s.books[0], T), "mastered");

/* 读满 3 次且未到复习日 → solid */
s = emptyState();
s.books.push({ id: "b1", title: "B1", level: "B", group: "RAZ", mastered: false, targetReads: 3 });
for (let i = 0; i < 3; i++) s.logs.push({ id: "l" + i, date: T, bookId: "b1", kind: "read", minutes: 5 });
eq("读 3 次计数", Logic.readCountOf(s, "b1"), 3);
eq("读 3 次状态 solid", Logic.bookStatus(s, s.books[0], T), "solid");

/* ---------- 8. 统计汇总 ---------- */
s = emptyState();
s.books.push(
  { id: "b1", title: "B1", level: "B", group: "RAZ", mastered: false },
  { id: "b2", title: "B2", level: "B", group: "RAZ", mastered: false }
);
s.logs.push(
  { id: "l1", date: T, bookId: "b1", kind: "read", minutes: 10 },
  { id: "l2", date: Logic.addDaysKey(T, -1), bookId: "b1", kind: "read", minutes: 12 },
  { id: "l3", date: Logic.addDaysKey(T, -9), bookId: "b2", kind: "read", minutes: 6 }
);
const st = Logic.stats(s, T);
eq("统计 去重本数", st.uniqueBooks, 2);
eq("统计 总遍数", st.totalReads, 3);
eq("统计 总分钟", st.minutes, 28);
eq("统计 近 7 天", st.last7Reads, 2);
eq("统计 近 30 天", st.last30Reads, 3);
eq("统计 书架数", st.shelf, 2);

/* ---------- 9. 柱状图与日历 ---------- */
const bk = Logic.buckets(s, 7, T);
eq("柱状图 7 根", bk.length, 7);
eq("柱状图最后一根是今天", bk[bk.length - 1].key, T);
eq("柱状图今天计数", bk[bk.length - 1].count, 1);

const cal = Logic.calendar(s, 2026, 11); // 2026 年 12 月
eq("日历格子数 = 前置空格 + 当月天数", cal.length, new Date(2026, 11, 1).getDay() + 31);
eq("12 月 1 日位置", cal[new Date(2026, 11, 1).getDay()].day, 1);

/* ---------- 10. 选书建议 ---------- */
s = emptyState();
s.books.push(
  { id: "due", title: "该复习的", level: "A", group: "RAZ", mastered: false },
  { id: "freshB", title: "本级新书", level: "B", group: "RAZ", mastered: false },
  { id: "freshD", title: "高一级新书", level: "D", group: "RAZ", mastered: false }
);
s.logs.push({ id: "l1", date: Logic.addDaysKey(T, -10), bookId: "due", kind: "read", minutes: 5 });
const sug = Logic.suggestBooks(s, 5, T);
eq("建议第一是本该复习的", sug[0].id, "due");
eq("新书里当前级别排前面", sug[1].id, "freshB");
eq("建议不重复", sug.length, 3);

/* 空书架返回空数组 */
eq("空书架建议为空", Logic.suggestBooks(emptyState(), 5, T), []);

/* ---------- 11. 拼读与高频词 ---------- */
s = emptyState();
const ps0 = Logic.phonicsStats(s);
eq("拼读阶段总数", ps0.stages, 7);
eq("拼读已完成 0", ps0.stagesDone, 0);
ok("拼读词库应有内容", ps0.wordsTotal > 200, ps0.wordsTotal);
s.phonics.s1 = { done: true };
eq("标记 s1 完成", Logic.phonicsStats(s).stagesDone, 1);
s.phonicsWords["cat"] = true;
eq("标记一个词", Logic.phonicsStats(s).wordsKnown, 1);

const ss = Logic.sightStats(s);
eq("高频词总数 92", ss.total, 92);
s.sight["the"] = true; s.sight["and"] = true;
eq("高频词已认 2", Logic.sightStats(s).known, 2);

/* ---------- 12. 录音容量控制 ---------- */
let recs = [];
for (let i = 0; i < 50; i++) {
  recs = Logic.pushRec(recs, { id: "r" + i, data: "x".repeat(1000) }).list;
}
ok("录音条数不超过上限", recs.length <= Logic.MAX_RECS, recs.length);
eq("录音保留最新一条在最前", recs[0].id, "r49");

let big = [];
big = Logic.pushRec(big, { id: "huge", data: "x".repeat(4 * 1024 * 1024) }).list;
eq("超大录音不保留", big.length, 0);

/* ---------- 13. 导出 / 导入校验 ---------- */
s = emptyState();
const payload = Logic.exportPayload(s);
eq("导出带应用名", payload.app, "英语学习中心");
ok("导出带时间戳", typeof payload.exportedAt === "string" && payload.exportedAt.length > 10);
eq("校验自己的导出文件", Logic.validateImport(payload).ok, true);
eq("校验空对象失败", Logic.validateImport({}).ok, false);
eq("校验 null 失败", Logic.validateImport(null).ok, false);
eq("校验缺 books 失败", Logic.validateImport({ data: { logs: [] } }).ok, false);
eq("兼容裸数据导入", Logic.validateImport({ books: [], logs: [] }).ok, true);

/* ---------- 14. 数据完整性抽查 ---------- */
ok("拼读 7 个阶段齐全", DATA.phonics.length === 7 && DATA.phonics.every(p => p.id && p.groups.length));
ok("每个拼读组都有词", DATA.phonics.every(p => p.groups.every(g => Array.isArray(g.words) && g.words.length > 0)));
ok("动画资源有链接", DATA.videos.every(v => v.links && v.links.length > 0));
ok("资源网站有网址", DATA.sites.every(x => /^https?:\/\//.test(x.url)));
ok("经典绘本数量", DATA.classics.length >= 60, DATA.classics.length);
ok("经典绘本难度合法", DATA.classics.every(b => [1, 2, 3, 4].includes(b.lv)));
ok("高频词无重复", (() => {
  const all = DATA.sight.prePrimer.words.concat(DATA.sight.primer.words);
  return new Set(all).size === all.length;
})());
ok("方法论 10 条", DATA.tips.length === 10);

/* ---------- 15. 媒介分级 / 动画 / 音频（路线图整合） ---------- */
ok("媒介分 5 级", DATA.mediaLevels.length === 5);
eq("分级 id 连续 1-5", DATA.mediaLevels.map(l => l.id).join(","), "1,2,3,4,5");
ok("每部动画等级合法", DATA.videos.every(v => v.lv >= 1 && v.lv <= 5), DATA.videos.filter(v => !(v.lv >= 1 && v.lv <= 5)).map(v => v.name));
ok("每个音频等级合法", DATA.audios.every(a => a.lv >= 1 && a.lv <= 5), DATA.audios.filter(a => !(a.lv >= 1 && a.lv <= 5)).map(a => a.name));
ok("动画都有 why / how", DATA.videos.every(v => v.why && v.how));
ok("音频都有 why / how", DATA.audios.every(a => a.why && a.how));
ok("动画链接格式正确", DATA.videos.every(v => v.links.length > 0 && v.links.every(l => l.t && (l.u || l.q || l.s))));
ok("音频链接格式正确", DATA.audios.every(a => a.links.length > 0 && a.links.every(l => l.t && (l.u || l.q || l.s))));
ok("动画名称不重复", new Set(DATA.videos.map(v => v.name)).size === DATA.videos.length);
ok("音频名称不重复", new Set(DATA.audios.map(a => a.name)).size === DATA.audios.length);

/* 路线图：4 个阶段，内容与图片一致 */
eq("路线图 4 个阶段", DATA.route.stages.length, 4);
ok("每个阶段都有资源和方法", DATA.route.stages.every(s => s.items.length > 0 && s.method.length > 0));
const routeText = JSON.stringify(DATA.route);
const routeMust = ["Wow English", "Big Muzzy", "小猪佩奇", "本和霍利", "布鲁伊", "西游记", "女巫麦格",
  "青蛙与蟾蜍", "女巫温妮", "小猪梅西", "大侦探内特", "螺丝钉", "Do You Know", "驯龙大师", "神奇树屋", "疯狂学校"];
ok("路线图含全部关键资源", routeMust.every(k => routeText.includes(k)),
  routeMust.filter(k => !routeText.includes(k)));

/* 动画 / 音频清单里也要能找到这些资源 */
const videoNames = DATA.videos.map(v => v.name).join("|");
const audioNames = DATA.audios.map(a => a.name).join("|");
ok("动画清单含路线图动画", ["Wow English", "Big Muzzy", "小猪佩奇", "本和霍利", "布鲁伊", "西游记", "女巫麦格", "螺丝钉", "Do You Know"]
  .every(k => videoNames.includes(k)));
ok("音频清单含裸听桥梁书", ["青蛙与蟾蜍", "女巫温妮", "小猪梅西", "大侦探内特"].every(k => audioNames.includes(k)));
ok("音频清单含章节书", ["驯龙大师", "神奇树屋", "疯狂学校"].every(k => audioNames.includes(k)));
ok("有路线图来源标记", DATA.videos.filter(v => v.src === "route").length >= 8,
  DATA.videos.filter(v => v.src === "route").length);
ok("音频也标了路线图来源", DATA.audios.filter(a => a.src === "route").length >= 10,
  DATA.audios.filter(a => a.src === "route").length);

/* 每个等级至少有一条动画和一条音频，保证筛选后不会空 */
[1, 2, 3, 4, 5].forEach(lv => {
  ok("L" + lv + " 有动画", DATA.videos.some(v => v.lv === lv));
  ok("L" + lv + " 有音频", DATA.audios.some(a => a.lv === lv));
});

/* ---------- 16. RAZ 平行书单 ---------- */
eq("平行书单 16 个 RAZ 档位", new Set(DATA.parallel.map(p => p.lv)).size, 16);
ok("平行书单 id 唯一", new Set(DATA.parallel.map(p => p.id)).size === DATA.parallel.length);
ok("每套都有中英文名和类型", DATA.parallel.every(p => p.cn && p.en && p.type));
ok("档位都能对上 RAZ 体系", DATA.parallel.every(p => {
  const i = Logic.razIndex(String(p.lv).split("-")[0]);
  return i >= 0 && i < 29;
}), DATA.parallel.filter(p => {
  const i = Logic.razIndex(String(p.lv).split("-")[0]);
  return !(i >= 0 && i < 29);
}).map(p => p.lv + ":" + p.cn));

const parNames = DATA.parallel.map(p => p.cn);
const dupNames = (() => {
  const c = {};
  parNames.forEach(n => { c[n] = (c[n] || 0) + 1; });
  return Object.keys(c).filter(n => c[n] > 1);
})();
ok("重名系列都附了说明", dupNames.every(n =>
  DATA.parallel.filter(p => p.cn === n).every(p => p.note && p.note.length > 10)
), dupNames);

const mustHaveSeries = ["培生预备级", "红火箭", "海尼曼", "学乐小读者", "牛津树", "牛津小土豆",
  "小猪小象", "饼干狗", "小毛怪", "Fly Guy", "女巫温妮", "青蛙与蟾蜍", "小猪梅西", "大猫",
  "国家地理分级", "神奇树屋", "驯龙大师", "疯狂学校", "哈利波特", "霍比特人", "夏洛的网"];
ok("书单覆盖关键系列", mustHaveSeries.every(k => parNames.some(n => n.indexOf(k) >= 0)),
  mustHaveSeries.filter(k => !parNames.some(n => n.indexOf(k) >= 0)));

/* 每个 RAZ 档位都有书，且档位顺序可排 */
const parLevels = [...new Set(DATA.parallel.map(p => p.lv))];
ok("档位按 RAZ 顺序可排序",
  parLevels.map(l => Logic.razIndex(String(l).split("-")[0])).every(i => i >= 0));

/* ---------- 17. 电子资源渠道 ---------- */
eq("电子资源渠道 7 个", DATA.ebookChannels.length, 7);
ok("渠道 id 唯一", new Set(DATA.ebookChannels.map(c => c.id)).size === DATA.ebookChannels.length);
ok("每个渠道都有 url / 价格 / 说明", DATA.ebookChannels.every(c =>
  /^https?:\/\//.test(c.url) && c.price && c.note && c.short));
ok("covers 只引用书单里真实存在的 id", DATA.ebookChannels.every(c =>
  !c.covers || c.covers.every(id => DATA.parallel.some(p => p.id === id))),
  [].concat(...DATA.ebookChannels.filter(c => c.covers).map(c => c.covers.filter(id => !DATA.parallel.some(p => p.id === id)))));

const oxford = DATA.ebookChannels.find(c => c.id === "oxfordowl");
ok("Oxford Owl 覆盖牛津树 8 个 Stage", !!oxford && ["ort-1", "ort-2", "ort-3", "ort-4", "ort-5", "ort-6", "ort-7", "ort-8"]
  .every(id => oxford.covers.includes(id)));
ok("Oxford Owl 也覆盖女巫温妮", !!oxford && oxford.covers.includes("winnie-witch"));
const gut = DATA.ebookChannels.find(c => c.id === "gutenberg");
ok("Gutenberg 覆盖公有领域经典",
  !!gut && ["anne-green-gables", "black-beauty", "sherlock", "around-world", "christmas-carol"]
    .every(id => gut.covers.includes(id)));

const onlineIds = new Set();
DATA.ebookChannels.forEach(c => {
  if (c.access === "online" && c.covers) c.covers.forEach(id => onlineIds.add(id));
});
eq("可免费在线阅读共 14 套", onlineIds.size, 14);
ok("可在线阅读的都来自 Oxford Owl / Gutenberg", DATA.ebookChannels
  .filter(c => c.access === "online").length === 2);

/* 每套书至少有一个渠道 */
ok("每套书都至少有一个检索渠道", DATA.parallel.every(p =>
  DATA.ebookChannels.some(c => !c.covers || c.covers.includes(p.id))));
/* 需要外网的渠道要如实标注 */
ok("外网渠道都标了 vpn", DATA.ebookChannels.filter(c =>
  ["openlib", "archive", "epic"].includes(c.id)).every(c => c.vpn === true));

/* ---------- 18. 资料清单解析与覆盖率分析 ---------- */
eq("normText 去符号", Logic.normText("Hello, World! (1)"), "helloworld1");

const vaultText = [
  "D:\\英语资料\\RAZ\\RAZ-aa\\At the Park.pdf",
  "D:\\英语资料\\RAZ\\RAZ-B\\The Big Cat.mp4",
  "D:\\英语资料\\小猪佩奇 英文版\\S1-01 Muddy Puddles.mp4",
  "牛津树L6-05 The Laughing Princess.mp3",
  "D:\\英语资料\\海尼曼GK\\01 At the Market.pdf",
  "D:\\英语资料\\自然拼读\\Alphablocks S1.mp4",
  "D:\\英语资料\\儿歌\\Super Simple Songs 合集.mp3",
  "D:\\英语资料\\国家地理分级L2\\Volcanoes.pdf",
  "D:\\英语资料\\随便什么.pdf",
  "D:\\英语资料\\filelist.txt",
  "D:\\英语资料\\Desktop.ini",
  ""
].join("\n");

const vr = Logic.parseResourceList(vaultText);
eq("资料解析条数（跳过 filelist.txt / Desktop.ini）", vr.length, 9);
eq("RAZ → 分类", vr[0].cat, "raz");
eq("RAZ → 类型", vr[0].kind, "ebook");
eq("RAZ 级别 AA", vr[0].level, "RAZ AA");
eq("RAZ 级别 B", vr[1].level, "RAZ B");
eq("RAZ → 视频类型", vr[1].kind, "video");
eq("小猪佩奇 → 分类", vr[2].cat, "peppa");
eq("小猪佩奇 → 无级别", vr[2].level, "");
eq("牛津树 → 分类", vr[3].cat, "ort");
eq("牛津树 Stage 识别", vr[3].level, "ORT 6");
eq("牛津树 → 音频类型", vr[3].kind, "audio");
eq("海尼曼 → 分类", vr[4].cat, "heinemann");
eq("海尼曼级别", vr[4].level, "海尼曼 GK");
eq("自然拼读 → 分类", vr[5].cat, "phonics");
eq("儿歌 → 分类", vr[6].cat, "songs");
eq("国家地理 → 分类", vr[7].cat, "natgeo");
eq("识别不出归到其他", vr[8].cat, "other");

const dupRes = Logic.parseResourceList("a\\b\\c.mp3\na\\b\\c.mp3\n# 注释行\n");
eq("重复路径去重、注释跳过", dupRes.length, 1);

const vstate = { vault: { items: vr, updatedAt: "2026-12-12" } };
const van = Logic.vaultAnalysis(vstate);
eq("RAZ 覆盖级别数", van.razCovered, 2);
ok("书单命中包含牛津树 L6", van.catalog.hit.some(i => i.id === "ort-6"),
  van.catalog.hit.map(i => i.cn));
ok("动画命中包含小猪佩奇", van.videos.hit.some(v => v.name.indexOf("小猪佩奇") >= 0),
  van.videos.hit.map(v => v.name));
ok("分析总数一致", van.total === 9, van.total);

/* ---------- 输出 ---------- */
console.log("");
console.log("通过: " + pass + "   失败: " + fail);
if (fail) {
  console.log("\n失败项：");
  failures.forEach(f => console.log("  ✗ " + f));
  process.exitCode = 1;
} else {
  console.log("全部断言通过 ✓");
}
