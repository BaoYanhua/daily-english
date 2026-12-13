/* ============================================================================
 * 视图：记录与统计
 * ==========================================================================*/

ELS.register("logs", function () {
  var S = ELS.state;
  var esc = ELS.esc;
  var T = Logic.todayKey();
  var st = Logic.stats(S, T);
  var ui = ELS.ui;

  /* ---- KPI ---- */
  var kpi = '<div class="grid g4">' +
    '<div class="kpi"><div class="kpi-label">读过的书</div>' +
      '<div class="kpi-num">' + st.uniqueBooks + '<small>本</small></div>' +
      '<div class="kpi-foot">书架共 ' + st.shelf + ' 本</div></div>' +
    '<div class="kpi k-green"><div class="kpi-label">累计朗读</div>' +
      '<div class="kpi-num">' + st.totalReads + '<small>遍</small></div>' +
      '<div class="kpi-foot">近 30 天 ' + st.last30Reads + ' 遍</div></div>' +
    '<div class="kpi k-gold"><div class="kpi-label">累计时长</div>' +
      '<div class="kpi-num">' + st.minutes + '<small>分钟</small></div>' +
      '<div class="kpi-foot">约 ' + (st.minutes / 60).toFixed(1) + ' 小时</div></div>' +
    '<div class="kpi k-blue"><div class="kpi-label">打卡天数</div>' +
      '<div class="kpi-num">' + st.activeDays + '<small>天</small></div>' +
      '<div class="kpi-foot">当前连续 ' + st.streak + ' 天</div></div>' +
  '</div>';

  /* ---- 14 天趋势 ---- */
  var b14 = Logic.buckets(S, 14, T);
  var maxC = Math.max.apply(null, b14.map(function (d) { return d.count; }).concat([1]));
  var chart = '<div class="card">' +
    '<div class="card-hd"><div><div class="card-title"><span class="ico">📈</span>最近 14 天</div>' +
      '<div class="card-sub">每天朗读的次数</div></div>' +
      '<span class="badge">平均 ' + (st.last7Reads / 7).toFixed(1) + ' 遍 / 天（近 7 天）</span></div>' +
    '<div class="chart" style="height:130px">' +
      b14.map(function (d) {
        var hpx = d.count ? Math.max(9, Math.round(d.count / maxC * 92)) : 3;
        return '<div class="chart-col">' +
          '<div class="chart-v">' + (d.count || "") + '</div>' +
          '<div class="chart-bar ' + (d.count ? "" : "is-zero") + " " + (d.isToday ? "is-today" : "") + '" style="height:' + hpx + 'px"></div>' +
          '<div class="chart-lb">' + d.label + '</div>' +
        '</div>';
      }).join("") +
    '</div>' +
  '</div>';

  /* ---- 日历 ---- */
  var cells = Logic.calendar(S, ui.calY, ui.calM);
  var monthReads = S.logs.filter(function (l) {
    return l.date.indexOf(ui.calY + "-" + Logic.pad(ui.calM + 1)) === 0 && l.kind !== "listen";
  }).length;

  var cal = '<div class="card">' +
    '<div class="card-hd">' +
      '<div><div class="card-title"><span class="ico">🗓️</span>' + ui.calY + ' 年 ' + (ui.calM + 1) + ' 月</div>' +
      '<div class="card-sub">本月朗读 ' + monthReads + ' 遍</div></div>' +
      '<div class="row-tight">' +
        '<button class="icon-btn" data-act="calPrev" title="上个月">‹</button>' +
        '<button class="icon-btn" data-act="calNext" title="下个月">›</button>' +
      '</div>' +
    '</div>' +
    '<div class="cal">' +
      ["日", "一", "二", "三", "四", "五", "六"].map(function (w) { return '<div class="cal-hd">' + w + '</div>'; }).join("") +
      cells.map(function (c) {
        if (c.blank) return '<div class="cal-d blank"></div>';
        return '<div class="cal-d ' + (c.lv ? "lv" + c.lv : "") + " " + (c.isToday ? "today" : "") + '" title="' + c.key + '">' + c.day + '</div>';
      }).join("") +
    '</div>' +
    '<div class="row" style="margin-top:12px;gap:14px;font-size:11.5px;color:var(--muted)">' +
      '<span class="row-tight"><i style="width:10px;height:10px;border-radius:3px;background:#fdefe6;border:1px solid #f7dcc8;display:inline-block"></i> 1 遍</span>' +
      '<span class="row-tight"><i style="width:10px;height:10px;border-radius:3px;background:#fbdfcd;border:1px solid #f5c7ab;display:inline-block"></i> 2 遍</span>' +
      '<span class="row-tight"><i style="width:10px;height:10px;border-radius:3px;background:#f2b596;border:1px solid #ec9d78;display:inline-block"></i> 3 遍以上</span>' +
    '</div>' +
  '</div>';

  /* ---- 明细 ---- */
  var recent = S.logs.slice().sort(function (a, b) {
    if (a.date !== b.date) return a.date < b.date ? 1 : -1;
    return String(b.id).localeCompare(String(a.id));
  }).slice(0, 40);

  var rows = recent.length
    ? '<table class="tbl"><thead><tr>' +
        '<th>日期</th><th>书名</th><th>级别</th><th>类型</th><th style="text-align:right">时长</th>' +
      '</tr></thead><tbody>' +
      recent.map(function (l) {
        return '<tr>' +
          '<td class="num" style="white-space:nowrap;color:var(--muted)">' + Logic.fmtMD(l.date) + '</td>' +
          '<td>' + esc(l.title || "（已删除的书）") + '</td>' +
          '<td><span class="badge badge-level">' + esc(String(l.level || "").toUpperCase()) + '</span></td>' +
          '<td><span class="badge ' + (l.kind === "listen" ? "badge-info" : "") + '">' + (l.kind === "listen" ? "听读" : "朗读") + '</span></td>' +
          '<td class="num" style="text-align:right">' + (l.minutes || 0) + '′</td>' +
        '</tr>';
      }).join("") +
      '</tbody></table>'
    : '<div class="empty"><span class="big">📝</span>还没有阅读记录。去书架点一次「读一遍」就有了。</div>';

  var detail = '<div class="card">' +
    '<div class="card-hd"><div><div class="card-title"><span class="ico">📝</span>阅读明细</div>' +
    '<div class="card-sub">最近 ' + recent.length + ' 条</div></div></div>' +
    rows +
  '</div>';

  /* ---- 录音档案 ---- */
  var recs = S.recs || [];
  var recSize = 0;
  recs.forEach(function (r) { recSize += (r.data ? r.data.length : 0); });

  var recHtml = recs.length
    ? recs.slice(0, 30).map(function (r) {
        return '<div class="rec-take">' +
          '<span class="badge badge-ok">' + esc(r.date) + '</span>' +
          '<span style="flex:1;min-width:0;font-size:12.5px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">' + esc(r.label || "") + '</span>' +
          '<span style="font-size:11.5px;color:var(--muted)">' + (r.dur || 0) + '″</span>' +
          '<audio controls preload="none" src="' + r.data + '" style="height:30px;max-width:170px"></audio>' +
          '<button class="icon-btn" data-act="delRec" data-id="' + r.id + '" title="删除">🗑</button>' +
        '</div>';
      }).join("")
    : '<div class="empty"><span class="big">🎙️</span>还没有录音。到书架点 🎙️ 或做「跟读录音」任务时录。</div>';

  var recCard = '<div class="card">' +
    '<div class="card-hd"><div><div class="card-title"><span class="ico">🎙️</span>录音档案</div>' +
    '<div class="card-sub">共 ' + recs.length + ' 条 · 占用约 ' + (recSize * 0.75 / 1024 / 1024).toFixed(1) + ' MB（存在本机，不上传）</div></div></div>' +
    '<div class="stack" style="gap:7px">' + recHtml + '</div>' +
    (recs.length > 30 ? '<div class="hint" style="margin-top:10px">只显示最近 30 条，更早的可在录音弹窗里查看。</div>' : '') +
  '</div>';

  return '<div class="stack">' + kpi + chart + '<div class="grid g2">' + cal + detail + '</div>' + recCard + '</div>';
});

/* ---------------- 动作 ---------------- */

ELS.act("calPrev", function () {
  var ui = ELS.ui;
  ui.calM--;
  if (ui.calM < 0) { ui.calM = 11; ui.calY--; }
  ELS.render();
});

ELS.act("calNext", function () {
  var ui = ELS.ui;
  ui.calM++;
  if (ui.calM > 11) { ui.calM = 0; ui.calY++; }
  ELS.render();
});
