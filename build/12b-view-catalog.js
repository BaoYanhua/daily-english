/* ============================================================================
 * 视图：经典书单（RAZ 平行书单）—— 标记已买
 * ==========================================================================*/

function catalogFirstLv(lv) { return String(lv).split("-")[0]; }

function catalogIsBought(S, id) {
  return !!(S.checklist && S.checklist[id]);
}

function catalogShelfBook(S, id) {
  for (var i = 0; i < S.books.length; i++) {
    if (S.books[i].catalogId === id) return S.books[i];
  }
  return null;
}

function catalogStats(S) {
  var out = { total: DATA.parallel.length, bought: 0, shelf: 0 };
  DATA.parallel.forEach(function (it) {
    if (catalogIsBought(S, it.id)) out.bought++;
    if (catalogShelfBook(S, it.id)) out.shelf++;
  });
  out.todo = out.total - out.bought;
  return out;
}

ELS.register("catalog", function () {
  var S = ELS.state;
  var esc = ELS.esc;
  var filter = ELS.ui.catalogFilter || "all";
  var q = String(ELS.ui.catalogQuery || "").toLowerCase().trim();
  var st = catalogStats(S);

  /* ---- 过滤 ---- */
  var list = DATA.parallel.filter(function (it) {
    if (filter === "bought" && !catalogIsBought(S, it.id)) return false;
    if (filter === "todo" && catalogIsBought(S, it.id)) return false;
    if (filter === "shelf" && !catalogShelfBook(S, it.id)) return false;
    if (filter === "online" && ebookStatus(it.id) !== "online") return false;
    if (q) {
      var hay = (it.cn + " " + it.en + " " + it.type).toLowerCase();
      if (hay.indexOf(q) < 0) return false;
    }
    return true;
  });

  /* ---- 按 RAZ 档位分组 ---- */
  var order = [];
  var byLv = {};
  list.forEach(function (it) {
    if (!byLv[it.lv]) { byLv[it.lv] = []; order.push(it.lv); }
    byLv[it.lv].push(it);
  });
  order.sort(function (a, b) { return Logic.razIndex(catalogFirstLv(a)) - Logic.razIndex(catalogFirstLv(b)); });

  /* ---- 顶部进度 ---- */
  var pct = Math.round(st.bought * 100 / st.total);
  var head =
    '<div class="card">' +
      '<div class="card-hd">' +
        '<div><div class="card-title"><span class="ico">🗂️</span>RAZ 平行书单</div>' +
        '<div class="card-sub">RAZ 之外横向拓展的 ' + st.total + ' 套书 · 标记你真的买过的，剩下的就是补货清单</div></div>' +
        '<span class="badge ' + (st.bought ? "badge-ok" : "") + '">已买 ' + st.bought + ' / ' + st.total + '</span>' +
      '</div>' +
      '<div class="bar green" style="margin-bottom:14px"><i style="width:' + pct + '%"></i></div>' +
      '<div class="grid g3">' +
        '<div style="background:var(--green-soft);border-radius:13px;padding:11px 14px">' +
          '<div style="font-size:11.5px;color:#1f7a5f;font-weight:650">已买</div>' +
          '<div style="font-size:21px;font-weight:750;color:#1f7a5f">' + st.bought + '<small style="font-size:12px"> 套</small></div>' +
        '</div>' +
        '<div style="background:var(--gold-soft);border-radius:13px;padding:11px 14px">' +
          '<div style="font-size:11.5px;color:#96700f;font-weight:650">还没买</div>' +
          '<div style="font-size:21px;font-weight:750;color:#96700f">' + st.todo + '<small style="font-size:12px"> 套</small></div>' +
        '</div>' +
        '<div style="background:var(--bg-soft);border-radius:13px;padding:11px 14px">' +
          '<div style="font-size:11.5px;color:var(--muted);font-weight:650">已放进书架</div>' +
          '<div style="font-size:21px;font-weight:750;color:var(--ink-2)">' + st.shelf + '<small style="font-size:12px"> 套</small></div>' +
        '</div>' +
      '</div>' +
      '<div class="note n-info" style="margin-top:14px"><span class="ni">💡</span><div>' +
        '<b>怎么用：</b>买回来一套就点一下「我买了」；切到「还没买」就是一张待购清单，' +
        '带到书店或下单时直接照着看。标记「已买」后还能一键加进书架，开始记阅读进度。' +
      '</div></div>' +
    '</div>';

  /* ---- 筛选栏 ---- */
  var onlineCount = DATA.parallel.filter(function (it) { return ebookStatus(it.id) === "online"; }).length;
  var tabs = [
    ["all", "全部", st.total],
    ["bought", "已买", st.bought],
    ["todo", "还没买", st.todo],
    ["shelf", "在书架", st.shelf],
    ["online", "可在线阅读", onlineCount]
  ].map(function (t) {
    return '<button class="tab ' + (filter === t[0] ? "is-on" : "") + '" data-act="catalogFilter" data-filter="' + t[0] + '">' +
      t[1] + ' <span style="opacity:.6">' + t[2] + '</span></button>';
  }).join("");

  var bar =
    '<div class="card" style="padding:14px 16px">' +
      '<div class="row" style="justify-content:space-between">' +
        '<div class="tabbar">' + tabs + '</div>' +
        '<input class="inp" id="catSearch" placeholder="搜系列名…" value="' + esc(ELS.ui.catalogQuery || "") + '" style="width:170px">' +
      '</div>' +
    '</div>';

  /* ---- 分组渲染 ---- */
  var sections = order.map(function (lv) {
    var items = byLv[lv];
    var lvBought = items.filter(function (it) { return catalogIsBought(S, it.id); }).length;

    var cards = items.map(function (it) {
      var bought = catalogIsBought(S, it.id);
      var shelf = catalogShelfBook(S, it.id);
      return '<div class="cat-card ' + (bought ? "is-bought" : "") + '">' +
        '<div class="cat-name">' + esc(it.cn) + '</div>' +
        '<div class="cat-en">' + esc(it.en) + '</div>' +
        '<div class="row" style="gap:5px;margin-top:7px">' +
          '<span class="badge">' + esc(it.type) + '</span>' +
          '<span class="badge badge-level">RAZ ' + esc(it.lv) + '</span>' +
          (ebookStatus(it.id) === "online" ? '<span class="badge badge-ok">📖 在线可读</span>' : "") +
          (ebookMine(S, it.id) ? '<span class="badge badge-info">🔗 我的电子版</span>' : "") +
          (shelf ? '<span class="badge badge-ok">已在书架</span>' : "") +
        '</div>' +
        (it.note ? '<div class="cat-note">' + esc(it.note) + '</div>' : "") +
        '<div class="row" style="gap:6px;margin-top:10px">' +
          '<button class="btn btn-sm ' + (bought ? "btn-green" : "") + '" data-act="toggleBought" data-id="' + it.id + '">' +
            (bought ? "✓ 我已买" : "☐ 我买了") +
          '</button>' +
          (bought && !shelf
            ? '<button class="btn btn-sm" data-act="addCatalogToShelf" data-id="' + it.id + '">＋ 加入书架</button>'
            : "") +
        '</div>' +
      '</div>';
    }).join("");

    return '<div class="card" style="margin-bottom:14px">' +
      '<div class="card-hd">' +
        '<div style="display:flex;align-items:center;gap:9px">' +
          '<span class="badge badge-level" style="font-size:12.5px;padding:3px 11px">RAZ ' + lv + '</span>' +
          '<span class="card-sub" style="margin:0">' + items.length + ' 套 · 已买 ' + lvBought + ' / ' + items.length + '</span>' +
        '</div>' +
        (lvBought < items.length
          ? '<button class="btn btn-sm" data-act="buyLevel" data-lv="' + lv + '" data-n="' + items.length + '">本级全部标记已买</button>'
          : '<span class="badge badge-ok">本级已备齐</span>') +
      '</div>' +
      '<div class="grid g3">' + cards + '</div>' +
    '</div>';
  }).join("");

  if (!sections) {
    sections = '<div class="card"><div class="empty"><span class="big">🔍</span>' +
      (filter === "todo" ? "全部买齐了 🎉" : "没有符合条件的书") + '</div></div>';
  }

  return '<div class="stack">' + head + bar + sections +
    '<div class="card" style="text-align:center">' +
      '<div style="font-size:12px;color:var(--muted);line-height:1.8">' +
        '书单整理自「RAZ 平行书单」图 · 跨级的书只收一次，说明里写了它在哪几档出现<br>' +
        '<button class="link-btn" data-act="clearBought" style="margin-top:6px">清空所有「已买」标记</button>' +
      '</div>' +
    '</div>' +
  '</div>';
}, function (root) {
  var inp = root.querySelector("#catSearch");
  if (!inp) return;
  var timer = null;
  inp.addEventListener("input", function () {
    ELS.ui.catalogQuery = inp.value;
    clearTimeout(timer);
    timer = setTimeout(function () {
      ELS.render();
      var again = document.querySelector("#catSearch");
      if (again) {
        again.focus();
        try { again.setSelectionRange(again.value.length, again.value.length); } catch (e) { }
      }
    }, 280);
  });
});

/* ---------------- 动作 ---------------- */

ELS.act("catalogFilter", function (el) {
  ELS.ui.catalogFilter = el.getAttribute("data-filter");
  ELS.render();
});

ELS.act("toggleBought", function (el) {
  var S = ELS.state;
  var id = el.getAttribute("data-id");
  if (!S.checklist) S.checklist = {};
  if (S.checklist[id]) {
    delete S.checklist[id];
    ELS.commit();
    ELS.toast("已取消标记");
  } else {
    S.checklist[id] = { at: Logic.todayKey() };
    ELS.commit();
    ELS.toast("标记为已买 ✓");
  }
});

ELS.act("buyLevel", function (el) {
  var S = ELS.state;
  var lv = el.getAttribute("data-lv");
  var items = DATA.parallel.filter(function (it) { return it.lv === lv; });
  var missing = items.filter(function (it) { return !catalogIsBought(S, it.id); });
  if (!missing.length) return;
  if (!window.confirm("把 RAZ " + lv + " 档下剩下的 " + missing.length + " 套都标记为「已买」？")) return;
  if (!S.checklist) S.checklist = {};
  missing.forEach(function (it) { S.checklist[it.id] = { at: Logic.todayKey() }; });
  ELS.commit();
  ELS.toast("已标记 " + missing.length + " 套");
});

ELS.act("addCatalogToShelf", function (el) {
  var S = ELS.state;
  var id = el.getAttribute("data-id");
  var it = null;
  for (var i = 0; i < DATA.parallel.length; i++) if (DATA.parallel[i].id === id) it = DATA.parallel[i];
  if (!it) return;
  if (catalogShelfBook(S, id)) { ELS.toast("这套已经在书架上了"); return; }

  var title = it.cn;
  var dup = S.books.some(function (b) { return String(b.title).trim() === title; });
  if (dup) { ELS.toast("书架里已经有同名的书了"); return; }

  S.books.push({
    id: Logic.uid("book"),
    title: title,
    author: "",
    level: Logic.normalizeLevel(catalogFirstLv(it.lv)) || "B",
    group: "平行书单",
    targetReads: 3,
    mastered: false,
    note: it.en,
    addedAt: Logic.todayKey(),
    catalogId: it.id
  });
  if (!S.checklist) S.checklist = {};
  S.checklist[it.id] = { at: Logic.todayKey() };
  ELS.commit();
  ELS.toast("已加入书架：可以开始记阅读进度了");
});

ELS.act("clearBought", function () {
  var S = ELS.state;
  var n = Object.keys(S.checklist || {}).length;
  if (!n) { ELS.toast("还没有任何标记"); return; }
  if (!window.confirm("清空全部 " + n + " 个「已买」标记？\n\n书架里的书不受影响。")) return;
  S.checklist = {};
  ELS.commit();
  ELS.toast("已清空标记");
});

/* 保存用户自己的电子版链接（网盘分享页、在线文档等） */
ELS.act("setEbookLink", function (el) {
  var S = ELS.state;
  var id = el.getAttribute("data-id");
  var cur = (S.ebookLinks && S.ebookLinks[id]) || "";
  var v = window.prompt("粘贴这套书的电子版链接（网盘分享页、在线文档都可以）。\n留空并点确定 = 删除已存的链接。", cur);
  if (v === null) return;
  v = String(v).trim();
  if (!S.ebookLinks) S.ebookLinks = {};
  if (!v) {
    delete S.ebookLinks[id];
    ELS.commit();
    ELS.toast("已删除你的链接");
    return;
  }
  if (!/^https?:\/\//i.test(v)) {
    ELS.toast("链接需要以 http:// 或 https:// 开头");
    return;
  }
  S.ebookLinks[id] = v;
  ELS.commit();
  ELS.toast("已保存你的电子版链接");
});
