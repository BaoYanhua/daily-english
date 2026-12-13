/* ============================================================================
 * 视图：今日任务
 * ==========================================================================*/

ELS.register("today", function () {
  var S = ELS.state;
  var esc = ELS.esc;
  var T = Logic.todayKey();
  var st = Logic.stats(S, T);
  var dr = Logic.doneRatio(S, T);
  var plan = Logic.plan(S, T);
  var sug = Logic.suggestBooks(S, 3, T);
  var week = Logic.buckets(S, 7, T);
  var todayLogs = S.logs.filter(function (l) { return l.date === T; });
  var lvl = S.settings.level || "B";
  var lv = Logic.razByCode(lvl);
  var tip = DATA.tips[Logic.parseKey(T).getDate() % DATA.tips.length];
  var maxC = Math.max.apply(null, week.map(function (d) { return d.count; }).concat([1]));

  /* ---- 顶部四个指标 ---- */
  var kpi =
    '<div class="grid g4">' +
      '<div class="kpi">' +
        '<div class="kpi-label">今日完成</div>' +
        '<div class="kpi-num">' + dr.done + '<small>/ ' + dr.total + '</small></div>' +
        '<div class="bar ' + (dr.pct === 100 ? "green" : "") + '" style="margin-top:8px"><i style="width:' + dr.pct + '%"></i></div>' +
        '<div class="kpi-foot">' + (dr.pct === 100 ? "今天全勤，太棒了 🎉" : "还差 " + (dr.total - dr.done) + " 项") + '</div>' +
      '</div>' +
      '<div class="kpi k-gold">' +
        '<div class="kpi-label">连续打卡</div>' +
        '<div class="kpi-num">' + st.streak + '<small>天</small></div>' +
        '<div class="kpi-foot">' + (st.streak >= 7 ? "已经养成习惯了 🔥" : "坚持到 7 天会有惊喜") + '</div>' +
      '</div>' +
      '<div class="kpi k-green">' +
        '<div class="kpi-label">本周朗读</div>' +
        '<div class="kpi-num">' + st.last7Reads + '<small>遍</small></div>' +
        '<div class="kpi-foot">累计读过 ' + st.uniqueBooks + ' 本书</div>' +
      '</div>' +
      '<div class="kpi k-blue">' +
        '<div class="kpi-label">累计星星</div>' +
        '<div class="kpi-num">' + st.stars + '<small>⭐</small></div>' +
        '<div class="kpi-foot">每天做完任务就有</div>' +
      '</div>' +
    '</div>';

  /* ---- 今日任务 ---- */
  var tasks = plan.map(function (t) {
    var extra = "";
    if (t.id === "speak" && !t.done) {
      extra = '<button class="btn btn-sm" data-act="openRecQuick" style="flex:none">去录音</button>';
    }
    if (t.id === "read" && !t.done && sug.length) {
      extra = '<button class="btn btn-sm btn-primary" data-act="logRead" data-id="' + sug[0].id + '" style="flex:none">读这一本</button>';
    }
    return '<div class="task ' + (t.done ? "is-done" : "") + '" data-act="task" data-id="' + t.id + '">' +
      '<span class="task-check">✓</span>' +
      '<div class="task-body">' +
        '<div class="task-name">' + t.ico + ' ' + esc(t.name) + '</div>' +
        '<div class="task-hint">' + esc(t.hint) + '</div>' +
      '</div>' +
      extra +
      '<span class="task-star">' + (t.done ? "" : "+1 ⭐") + '</span>' +
    '</div>';
  }).join("");

  var taskCard =
    '<div class="card">' +
      '<div class="card-hd">' +
        '<div>' +
          '<div class="card-title"><span class="ico">📅</span>今日任务</div>' +
          '<div class="card-sub">' + Logic.fmtMDW(T) + ' · 当前 ' + Logic.levelLabel(lvl) + '</div>' +
        '</div>' +
        '<span class="badge ' + (dr.pct === 100 ? "badge-ok" : "badge-warn") + '">' + dr.done + '/' + dr.total + '</span>' +
      '</div>' +
      '<div class="task-list">' + tasks + '</div>' +
      (dr.pct === 100
        ? '<div class="note n-info" style="margin-top:14px"><span class="ni">🎉</span><div>今天全部完成！可以再奖励看一集动画，或者直接休息——明天的任务不会跑掉。</div></div>'
        : '') +
    '</div>';

  /* ---- 今天读什么 ---- */
  var sugHtml;
  if (!S.books.length) {
    sugHtml =
      '<div class="empty"><span class="big">📚</span>' +
        '书架还是空的。<br>先去「我的书架」把家里的 RAZ 录进来，<br>这里每天就会自动告诉你读哪一本。' +
        '<div style="margin-top:12px"><button class="btn btn-primary" data-act="goShelf">去添加书</button></div>' +
      '</div>';
  } else if (!sug.length) {
    sugHtml =
      '<div class="empty"><span class="big">✅</span>' +
        '书架上的书都读得差不多了。<br>可以加新书，或者把喜欢的书再读一遍。' +
      '</div>';
  } else {
    sugHtml = sug.map(function (b) {
      var reads = Logic.readCountOf(S, b.id);
      var due = Logic.isReviewDue(S, b, T);
      var last = Logic.lastReadOf(S, b.id);
      var meta = reads === 0
        ? "还没读过 · 建议先听读一遍"
        : "已读 " + reads + " 遍 · 上次 " + Logic.fmtMD(last) + (due ? " · 今天该复习了" : "");
      return '<div class="res" style="margin-bottom:9px">' +
        '<div class="res-ico" style="font-weight:780;font-size:15px">' + esc(String(b.level).toUpperCase()) + '</div>' +
        '<div class="res-body">' +
          '<div class="res-name">' + esc(b.title) + '</div>' +
          '<div class="res-meta">' + esc(meta) + '</div>' +
          '<div class="res-links">' +
            '<button class="btn btn-sm btn-primary" data-act="logRead" data-id="' + b.id + '">读一遍 +1⭐</button>' +
            '<button class="btn btn-sm" data-act="listenBook" data-id="' + b.id + '">听读</button>' +
            '<button class="btn btn-sm" data-act="recBook" data-id="' + b.id + '">🎙️</button>' +
          '</div>' +
        '</div>' +
      '</div>';
    }).join("");
  }

  var sugCard =
    '<div class="card">' +
      '<div class="card-hd">' +
        '<div class="card-title"><span class="ico">🎯</span>今天读什么</div>' +
        '<span class="card-sub">按复习节奏自动推荐</span>' +
      '</div>' +
      sugHtml +
    '</div>';

  /* ---- 本周节奏 ---- */
  var chart =
    '<div class="card">' +
      '<div class="card-hd">' +
        '<div class="card-title"><span class="ico">📊</span>最近 7 天</div>' +
        '<span class="card-sub">每天朗读次数</span>' +
      '</div>' +
      '<div class="chart">' +
        week.map(function (d) {
          var hpx = d.count ? Math.max(10, Math.round(d.count / maxC * 84)) : 3;
          return '<div class="chart-col">' +
            '<div class="chart-v">' + (d.count || "") + '</div>' +
            '<div class="chart-bar ' + (d.count ? "" : "is-zero") + " " + (d.isToday ? "is-today" : "") + '" style="height:' + hpx + 'px"></div>' +
            '<div class="chart-lb">' + d.weekday.replace("周", "") + '</div>' +
          '</div>';
        }).join("") +
      '</div>' +
    '</div>';

  /* ---- 今日已读 ---- */
  var logsHtml = todayLogs.length
    ? todayLogs.slice().reverse().map(function (l) {
        return '<div class="statline">' +
          '<span class="badge badge-level">' + esc(String(l.level || "").toUpperCase()) + '</span>' +
          '<span class="lb" style="min-width:0;flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">' +
            esc(l.title || "") + '</span>' +
          '<span class="badge">' + (l.kind === "listen" ? "听读" : "朗读") + '</span>' +
          '<span class="vl">' + (l.minutes || 0) + '′</span>' +
        '</div>';
      }).join("")
    : '<div class="empty" style="padding:22px"><span class="big">🌤️</span>今天还没开始，从「听读」开始最容易。</div>';

  var logsCard =
    '<div class="card">' +
      '<div class="card-hd">' +
        '<div class="card-title"><span class="ico">📖</span>今日已读</div>' +
        '<span class="card-sub">共 ' + todayLogs.length + ' 条记录</span>' +
      '</div>' + logsHtml +
    '</div>';

  /* ---- 家长锦囊 ---- */
  var tipCard =
    '<div class="card" style="background:linear-gradient(160deg,#fffaf4,#fdf1e6);border-color:#f6e3d2">' +
      '<div class="card-hd"><div class="card-title"><span class="ico">💡</span>家长锦囊</div>' +
        '<span class="card-sub">第 ' + ((Logic.parseKey(T).getDate() % DATA.tips.length) + 1) + ' / ' + DATA.tips.length + ' 条</span></div>' +
      '<div style="font-size:14.5px;font-weight:680;margin-bottom:5px">' + esc(tip.t) + '</div>' +
      '<div style="font-size:13px;color:var(--ink-2);line-height:1.75">' + esc(tip.d) + '</div>' +
      (lv ? '<div class="hr"></div><div style="font-size:12.5px;color:var(--muted);line-height:1.7">' +
        '<b style="color:var(--ink-2)">' + Logic.levelLabel(lv.c) + ' 这一级：</b>' + esc(lv.s) + '</div>' : '') +
    '</div>';

  return '<div class="stack">' + kpi +
    '<div class="grid g2">' + taskCard + '<div class="stack">' + sugCard + chart + '</div></div>' +
    '<div class="grid g2">' + logsCard + tipCard + '</div>' +
  '</div>';
});

/* ---- 今日任务相关动作 ---- */

ELS.act("task", function (el) {
  ELS.toggleTask(el.getAttribute("data-id"));
});

ELS.act("goShelf", function () {
  ELS.closeModal();
  ELS.go("shelf");
});

ELS.act("quickLogRead", function (el) {
  ELS.closeModal();
  ELS.logRead(el.getAttribute("data-id"), null, "read");
});

ELS.act("openRecQuick", function () {
  var S = ELS.state;
  var T = Logic.todayKey();
  var sug = Logic.suggestBooks(S, 1, T);
  var text = sug.length ? sug[0].title : "I can read a book.";
  ELS.openRecorder({ label: "今日跟读", text: text });
});

/* 侧边栏「快速记一笔」：从书架上挑一本，记一次朗读 */
ELS.act("quickLog", function () {
  var S = ELS.state;
  if (!S.books.length) {
    ELS.openModal(
      '<div class="modal-hd"><div><div class="modal-title">书架还是空的</div>' +
      '<div class="modal-sub">先添加一本书，才能记录阅读</div></div>' +
      '<button class="icon-btn" data-act="closeModal">✕</button></div>' +
      '<div class="empty"><span class="big">📚</span>去「我的书架」添加第一本书吧。</div>' +
      '<div style="margin-top:14px;text-align:right"><button class="btn btn-primary" data-act="goShelf">去添加</button></div>'
    );
    return;
  }
  var list = S.books.slice().sort(function (a, b) {
    var ad = Logic.isReviewDue(S, a) ? 0 : 1;
    var bd = Logic.isReviewDue(S, b) ? 0 : 1;
    if (ad !== bd) return ad - bd;
    return String(a.title).localeCompare(String(b.title));
  }).slice(0, 40);

  ELS.openModal(
    '<div class="modal-hd"><div><div class="modal-title">快速记一笔</div>' +
    '<div class="modal-sub">点一本书 → 记一次朗读（每本按 ' + (S.settings.minPerBook || 10) + ' 分钟计）</div></div>' +
    '<button class="icon-btn" data-act="closeModal">✕</button></div>' +
    '<div class="stack" style="gap:7px;max-height:60vh;overflow:auto">' +
      list.map(function (b) {
        var reads = Logic.readCountOf(S, b.id);
        return '<button class="res" style="text-align:left;width:100%" data-act="quickLogRead" data-id="' + b.id + '">' +
          '<div class="res-ico" style="font-weight:780;font-size:15px">' + ELS.esc(String(b.level).toUpperCase()) + '</div>' +
          '<div class="res-body"><div class="res-name">' + ELS.esc(b.title) + '</div>' +
          '<div class="res-meta">已读 ' + reads + ' 遍' + (Logic.isReviewDue(S, b) ? ' · 该复习' : '') + '</div></div>' +
        '</button>';
      }).join("") +
    '</div>'
  );
});
