/* ============================================================================
 * 视图：我的书架
 * ==========================================================================*/

function levelOrder(l) {
  var i = Logic.razIndex(l);
  if (i >= 0) return i;
  var m = String(l).match(/^lv([1-4])$/);
  if (m) return 100 + Number(m[1]);
  return 200;
}

function levelChip(l) {
  if (/^lv[1-4]$/.test(String(l))) return "经" + String(l).slice(2);
  return String(l).toUpperCase();
}

function addBooks(list, group) {
  var S = ELS.state;
  var have = {};
  S.books.forEach(function (b) { have[String(b.title).trim().toLowerCase()] = 1; });
  var added = 0, skipped = 0;
  list.forEach(function (it) {
    var title = String(it.title || "").trim();
    if (!title) return;
    var key = title.toLowerCase();
    if (have[key]) { skipped++; return; }
    have[key] = 1;
    S.books.push({
      id: Logic.uid("book"),
      title: title,
      author: it.author || "",
      level: Logic.normalizeLevel(it.level) || "B",
      group: group || it.group || "RAZ",
      targetReads: 3,
      mastered: false,
      note: "",
      addedAt: Logic.todayKey()
    });
    added++;
  });
  ELS.save();
  return { added: added, skipped: skipped };
}

function levelOptions(selected) {
  var sel = Logic.normalizeLevel(selected || "B");
  var out = ['<optgroup label="RAZ 分级">'];
  DATA.raz.forEach(function (r) {
    out.push('<option value="' + r.c + '"' + (r.c === sel ? " selected" : "") + '>RAZ ' + r.c.toUpperCase() +
      ' · 相当于 ' + r.g + ' 年级 · ' + r.lx + '</option>');
  });
  out.push('</optgroup><optgroup label="经典绘本难度">');
  [["lv1", "难度 1（aa–B）极简重复"], ["lv2", "难度 2（B–D）简单情节"], ["lv3", "难度 3（D–G）完整故事"], ["lv4", "难度 4（G–J）桥梁书"]].forEach(function (x) {
    out.push('<option value="' + x[0] + '"' + (x[0] === sel ? " selected" : "") + '>' + x[1] + '</option>');
  });
  out.push('</optgroup>');
  return out.join("");
}

ELS.register("shelf", function () {
  var S = ELS.state;
  var esc = ELS.esc;
  var T = Logic.todayKey();
  var filter = ELS.ui.shelfFilter || "all";

  var counts = { all: S.books.length, due: 0, fresh: 0, learning: 0, mastered: 0 };
  S.books.forEach(function (b) {
    var s = Logic.bookStatus(S, b, T);
    if (s === "new") counts.fresh++;
    else if (s === "due") counts.due++;
    else if (s === "mastered") counts.mastered++;
    else counts.learning++;
  });

  var tabs = [
    ["all", "全部", counts.all],
    ["due", "该复习", counts.due],
    ["fresh", "还没读", counts.fresh],
    ["learning", "在学", counts.learning],
    ["mastered", "已掌握", counts.mastered]
  ].map(function (t) {
    return '<button class="tab ' + (filter === t[0] ? "is-on" : "") + '" data-act="shelfFilter" data-filter="' + t[0] + '">' +
      t[1] + ' <span style="opacity:.65">' + t[2] + '</span></button>';
  }).join("");

  var list = S.books.slice().sort(function (a, b) {
    var d = levelOrder(a.level) - levelOrder(b.level);
    if (d !== 0) return d;
    return String(a.title).localeCompare(String(b.title));
  });

  if (filter === "due") list = list.filter(function (b) { return Logic.isReviewDue(S, b, T); });
  else if (filter === "fresh") list = list.filter(function (b) { return Logic.bookStatus(S, b, T) === "new"; });
  else if (filter === "learning") list = list.filter(function (b) {
    var s = Logic.bookStatus(S, b, T); return s === "learning" || s === "solid";
  });
  else if (filter === "mastered") list = list.filter(function (b) { return !!b.mastered; });

  var rows = list.map(function (b) {
    var reads = Logic.readCountOf(S, b.id);
    var st = Logic.bookStatus(S, b, T);
    var meta = Logic.statusMeta(st);
    var last = Logic.lastReadOf(S, b.id);
    var next = Logic.nextReviewOf(S, b);
    var target = b.targetReads || 3;
    var dots = "";
    for (var i = 0; i < Math.max(target, reads); i++) {
      dots += '<i class="' + (i < reads ? "on" : "") + '"></i>';
    }
    var metaBits = [];
    if (b.author) metaBits.push(esc(b.author));
    metaBits.push("已读 " + reads + " 遍");
    if (last) metaBits.push("上次 " + Logic.fmtMD(last));
    if (next && !b.mastered) metaBits.push("下次复习 " + Logic.fmtMD(next));

    return '<div class="res" data-title="' + esc(b.title.toLowerCase()) + '" style="margin-bottom:9px">' +
      '<div class="res-ico" style="font-weight:780;font-size:14px">' + esc(levelChip(b.level)) + '</div>' +
      '<div class="res-body">' +
        '<div class="res-name">' + esc(b.title) +
          ' <span class="' + meta.cls + '">' + meta.label + '</span>' +
          (b.group && b.group !== "RAZ" ? ' <span class="badge">' + esc(b.group) + '</span>' : '') +
        '</div>' +
        '<div class="res-meta">' + metaBits.join(" · ") + '</div>' +
        '<div class="res-links" style="align-items:center">' +
          '<span class="dots" title="已读 ' + reads + ' / 目标 ' + target + ' 遍">' + dots + '</span>' +
          '<button class="btn btn-sm btn-primary" data-act="logRead" data-id="' + b.id + '">读一遍</button>' +
          '<button class="btn btn-sm" data-act="listenBook" data-id="' + b.id + '">听读</button>' +
          '<button class="btn btn-sm" data-act="recBook" data-id="' + b.id + '">🎙️</button>' +
          '<button class="btn btn-sm" data-act="toggleMastered" data-id="' + b.id + '">' + (b.mastered ? "↩ 取消掌握" : "✓ 标记掌握") + '</button>' +
          '<button class="icon-btn" data-act="delBook" data-id="' + b.id + '" title="删除">🗑</button>' +
        '</div>' +
      '</div>' +
    '</div>';
  }).join("");

  if (!S.books.length) {
    rows = '<div class="empty"><span class="big">📚</span>' +
      '<b>书架还是空的</b><br><br>三种录入方式，选最省事的：<br>' +
      '① 家里有 RAZ 纸质书 → 用「批量导入」，一行一本；<br>' +
      '② 零散绘本 → 打开「经典书单」，勾选你有的；<br>' +
      '③ 就一两本 → 直接「添加单本」。' +
      '<div class="row" style="justify-content:center;margin-top:16px">' +
        '<button class="btn btn-primary" data-act="openBulk">批量导入 RAZ</button>' +
        '<button class="btn" data-act="openClassics">从经典书单选</button>' +
      '</div></div>';
  } else if (!list.length) {
    rows = '<div class="empty"><span class="big">🔍</span>这个分类下暂时没有书。</div>';
  }

  return '<div class="stack">' +
    '<div class="card">' +
      '<div class="card-hd">' +
        '<div><div class="card-title"><span class="ico">📚</span>书架</div>' +
        '<div class="card-sub">共 ' + S.books.length + ' 本 · 已掌握 ' + counts.mastered + ' 本 · 今天该复习 ' + counts.due + ' 本</div></div>' +
        '<div class="row">' +
          '<input class="inp" id="shelfSearch" placeholder="搜书名…" style="width:150px">' +
          '<button class="btn btn-sm" data-act="openAdd">＋ 添加单本</button>' +
          '<button class="btn btn-sm" data-act="openBulk">批量导入</button>' +
          '<button class="btn btn-sm" data-act="openClassics">经典书单</button>' +
        '</div>' +
      '</div>' +
      '<div class="tabbar" style="margin-bottom:16px">' + tabs + '</div>' +
      rows +
    '</div>' +
  '</div>';
}, function (root) {
  var inp = root.querySelector("#shelfSearch");
  if (!inp) return;
  inp.addEventListener("input", function () {
    var q = inp.value.trim().toLowerCase();
    var items = root.querySelectorAll("[data-title]");
    for (var i = 0; i < items.length; i++) {
      items[i].style.display = (!q || items[i].getAttribute("data-title").indexOf(q) >= 0) ? "" : "none";
    }
  });
});

/* ---------------- 书架动作 ---------------- */

ELS.act("shelfFilter", function (el) {
  ELS.ui.shelfFilter = el.getAttribute("data-filter");
  ELS.render();
});

ELS.act("openAdd", function () {
  var S = ELS.state;
  ELS.openModal(
    '<div class="modal-hd"><div><div class="modal-title">添加一本书</div>' +
    '<div class="modal-sub">书架上有什么，系统才能推荐什么</div></div>' +
    '<button class="icon-btn" data-act="closeModal">✕</button></div>' +
    '<div class="stack">' +
      '<div class="field"><label>书名</label>' +
        '<input class="inp" id="nbTitle" placeholder="例：The Very Hungry Caterpillar" data-autofocus></div>' +
      '<div class="field"><label>作者（可不填）</label>' +
        '<input class="inp" id="nbAuthor" placeholder="例：Eric Carle"></div>' +
      '<div class="field"><label>难度级别</label>' +
        '<select class="sel" id="nbLevel">' + levelOptions(S.settings.level) + '</select>' +
        '<div class="hint">不知道选哪个？纸质 RAZ 书上印着的字母就是级别。</div></div>' +
      '<div class="field"><label>目标朗读遍数</label>' +
        '<select class="sel" id="nbTarget">' +
          '<option value="2">2 遍</option><option value="3" selected>3 遍（推荐）</option>' +
          '<option value="4">4 遍</option><option value="5">5 遍</option></select></div>' +
      '<div class="row" style="justify-content:flex-end;margin-top:6px">' +
        '<button class="btn" data-act="closeModal">取消</button>' +
        '<button class="btn btn-primary" id="nbSave">添加</button></div>' +
    '</div>',
    {
      mount: function (root) {
        var t = root.querySelector("#nbTitle");
        var save = function () {
          var title = t.value.trim();
          if (!title) { ELS.toast("书名不能为空"); t.focus(); return; }
          var r = addBooks([{
            title: title,
            author: root.querySelector("#nbAuthor").value.trim(),
            level: root.querySelector("#nbLevel").value
          }], "RAZ");
          if (r.added) {
            var S2 = ELS.state;
            var b = S2.books[S2.books.length - 1];
            b.targetReads = Number(root.querySelector("#nbTarget").value) || 3;
            ELS.save();
          }
          ELS.closeModal();
          ELS.render();
          ELS.toast(r.added ? "已添加《" + title + "》" : "这本书已经在书架上了");
        };
        save && (root.querySelector("#nbSave").addEventListener("click", save));
        t.addEventListener("keydown", function (e) { if (e.key === "Enter") save(); });
      }
    }
  );
});

ELS.act("openBulk", function () {
  var S = ELS.state;
  ELS.openModal(
    '<div class="modal-hd"><div><div class="modal-title">批量导入</div>' +
    '<div class="modal-sub">一行一本，最适合一次性录入 RAZ 纸质书</div></div>' +
    '<button class="icon-btn" data-act="closeModal">✕</button></div>' +
    '<div class="stack">' +
      '<div class="field"><label>这批书的默认级别</label>' +
        '<select class="sel" id="bkLevel">' + levelOptions(S.settings.level) + '</select></div>' +
      '<div class="field"><label>书名清单</label>' +
        '<textarea class="txa" id="bkText" placeholder="一行一本，例如：\nThe Big Cat\nA Day at the Park\nMy Dog\n\n想单独标级别，就在后面加竖线：\nPig Out | C\nCat and Dog | B"></textarea>' +
        '<div class="hint">支持直接粘贴、支持从 Excel 复制一列。行首的「1.」这类序号会自动去掉。</div></div>' +
      '<div class="row" style="justify-content:flex-end">' +
        '<button class="btn" data-act="closeModal">取消</button>' +
        '<button class="btn btn-primary" id="bkGo">导入</button></div>' +
    '</div>',
    {
      mount: function (root) {
        root.querySelector("#bkGo").addEventListener("click", function () {
          var def = root.querySelector("#bkLevel").value;
          var list = Logic.parseBulk(root.querySelector("#bkText").value, def);
          if (!list.length) { ELS.toast("没解析到内容，检查一下是不是空的"); return; }
          var r = addBooks(list, "RAZ");
          ELS.closeModal();
          ELS.render();
          ELS.toast("导入成功 " + r.added + " 本" + (r.skipped ? "，跳过重复 " + r.skipped + " 本" : ""));
        });
      }
    }
  );
});

ELS.act("openClassics", function () {
  var S = ELS.state;
  var have = {};
  S.books.forEach(function (b) { have[String(b.title).trim().toLowerCase()] = 1; });

  var groups = { 1: [], 2: [], 3: [], 4: [] };
  DATA.classics.forEach(function (b) { groups[b.lv].push(b); });

  var names = { 1: "难度 1 · aa–B", 2: "难度 2 · B–D", 3: "难度 3 · D–G", 4: "难度 4 · G–J 桥梁书" };

  var body = [1, 2, 3, 4].map(function (lv) {
    return '<div style="margin-bottom:16px">' +
      '<div class="card-title" style="font-size:13.5px;margin-bottom:8px">' + names[lv] +
        ' <span class="badge">' + groups[lv].length + ' 本</span></div>' +
      groups[lv].map(function (b) {
        var owned = !!have[b.t.toLowerCase()];
        return '<label class="switch" style="padding:5px 0;display:flex;align-items:flex-start;gap:8px">' +
          '<input type="checkbox" data-lv="' + lv + '" data-t="' + ELS.esc(b.t) + '"' + (owned ? " disabled checked" : "") + '>' +
          '<span style="font-size:13px;line-height:1.45">' + ELS.esc(b.t) +
            (owned ? ' <span class="badge badge-ok">已在书架</span>' : '') +
            '<br><small style="color:var(--muted);font-size:11.5px">' + ELS.esc(b.a) + '</small></span>' +
        '</label>';
      }).join("") +
    '</div>';
  }).join("");

  ELS.openModal(
    '<div class="modal-hd"><div><div class="modal-title">经典绘本清单</div>' +
    '<div class="modal-sub">勾选你家里真的有的那几本，加进书架</div></div>' +
    '<button class="icon-btn" data-act="closeModal">✕</button></div>' +
    '<div style="max-height:62vh;overflow:auto;padding-right:4px">' + body + '</div>' +
    '<div class="row" style="justify-content:flex-end;margin-top:10px;border-top:1px solid var(--line-2);padding-top:12px">' +
      '<button class="btn" data-act="closeModal">取消</button>' +
      '<button class="btn btn-primary" id="clGo">加入书架</button></div>',
    {
      mount: function (root) {
        root.querySelector("#clGo").addEventListener("click", function () {
          var boxes = root.querySelectorAll("input[type=checkbox]:checked:not(:disabled)");
          var list = [];
          for (var i = 0; i < boxes.length; i++) {
            var lv = boxes[i].getAttribute("data-lv");
            list.push({ title: boxes[i].getAttribute("data-t"), level: "lv" + lv });
          }
          if (!list.length) { ELS.toast("还没有勾选任何书"); return; }
          var r = addBooks(list, "经典");
          ELS.closeModal();
          ELS.render();
          ELS.toast("已加入 " + r.added + " 本经典绘本");
        });
      }
    }
  );
});
