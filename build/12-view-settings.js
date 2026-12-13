/* ============================================================================
 * 视图：设置与备份
 * ==========================================================================*/

ELS.register("settings", function () {
  var S = ELS.state;
  var esc = ELS.esc;
  var s = S.settings;
  var avatars = ["🐰", "🐼", "🦊", "🐯", "🐨", "🦄", "🐳", "🌟", "🍎", "🎈"];
  var lastExport = S.meta && S.meta.lastExport;
  var daysSince = lastExport ? Logic.diffDays(Logic.todayKey(new Date(lastExport)), Logic.todayKey()) : null;
  var needBackup = daysSince === null || daysSince >= 14;
  var recSize = 0;
  (S.recs || []).forEach(function (r) { recSize += r.data ? r.data.length : 0; });

  var avatarRow = avatars.map(function (a) {
    return '<button class="tab ' + (s.avatar === a ? "is-on" : "") + '" data-act="pickAvatar" data-avatar="' + a + '" style="font-size:18px;padding:5px 11px">' + a + '</button>';
  }).join("");

  return '<div class="stack">' +

    (needBackup
      ? '<div class="note n-brand"><span class="ni">💾</span><div>' +
          '<b>建议现在就导出一次备份。</b>' + (lastExport ? '上次备份是 ' + daysSince + ' 天前。' : '还没有备份过。') +
          '数据只存在这台电脑的浏览器里，清理浏览器缓存或换电脑就会丢。导出成一个 JSON 文件，放网盘最稳。' +
        '</div></div>'
      : '') +

    '<div class="card">' +
      '<div class="card-hd"><div><div class="card-title"><span class="ico">👧</span>孩子信息与目标</div>' +
      '<div class="card-sub">这些设置会影响今日任务的推荐</div></div></div>' +

      '<div class="grid g2">' +
        '<div class="field"><label>称呼</label>' +
          '<input class="inp" id="stName" value="' + esc(s.name) + '" placeholder="例：朵朵">' +
          '<div class="hint">显示在左上角和标题里</div></div>' +

        '<div class="field"><label>头像</label>' +
          '<div class="tabbar" style="width:100%">' + avatarRow + '</div></div>' +

        '<div class="field"><label>当前 RAZ 级别</label>' +
          '<select class="sel" id="stLevel">' +
            DATA.raz.map(function (r) {
              return '<option value="' + r.c + '"' + (r.c === Logic.normalizeLevel(s.level) ? " selected" : "") + '>RAZ ' + r.c.toUpperCase() + ' · ' + r.g + ' 年级</option>';
            }).join("") +
          '</select>' +
          '<div class="hint">她读得最舒服、能独立读完的那一级（略有挑战但读得下去）</div></div>' +

        '<div class="field"><label>今年目标级别</label>' +
          '<select class="sel" id="stTarget">' +
            DATA.raz.map(function (r) {
              return '<option value="' + r.c + '"' + (r.c === Logic.normalizeLevel(s.targetLevel) ? " selected" : "") + '>RAZ ' + r.c.toUpperCase() + ' · ' + r.g + ' 年级</option>';
            }).join("") +
          '</select>' +
          '<div class="hint">一年级从 B–C 起步，一年到 F–G 就已经很好了</div></div>' +

        '<div class="field"><label>每天目标时长</label>' +
          '<select class="sel" id="stMin">' +
            [10, 15, 20, 25, 30, 40].map(function (m) {
              return '<option value="' + m + '"' + (Number(s.dailyMinutes) === m ? " selected" : "") + '>' + m + ' 分钟</option>';
            }).join("") +
          '</select>' +
          '<div class="hint">15–20 分钟是可持续的区间；周末可以多一点</div></div>' +

        '<div class="field"><label>每本书记多少分钟</label>' +
          '<select class="sel" id="stPerBook">' +
            [5, 8, 10, 15, 20].map(function (m) {
              return '<option value="' + m + '"' + (Number(s.minPerBook) === m ? " selected" : "") + '>' + m + ' 分钟 / 本</option>';
            }).join("") +
          '</select>' +
          '<div class="hint">点「读一遍」时按这个时长计入统计</div></div>' +
      '</div>' +

      '<div class="row" style="justify-content:flex-end;margin-top:16px">' +
        '<button class="btn btn-primary" data-act="saveSettings">保存设置</button>' +
      '</div>' +
    '</div>' +

    '<div class="card">' +
      '<div class="card-hd"><div><div class="card-title"><span class="ico">💾</span>数据备份</div>' +
      '<div class="card-sub">书架 ' + S.books.length + ' 本 · 记录 ' + S.logs.length + ' 条 · 录音 ' + (S.recs || []).length + ' 条（约 ' + (recSize * 0.75 / 1024 / 1024).toFixed(1) + ' MB）</div></div>' +
      (lastExport ? '<span class="badge badge-ok">上次备份 ' + daysSince + ' 天前</span>' : '<span class="badge badge-warn">从未备份</span>') +
      '</div>' +

      '<div class="grid g2">' +
        '<div style="background:var(--bg-soft);border-radius:14px;padding:14px 16px">' +
          '<div style="font-weight:680;font-size:14px;margin-bottom:6px">⬇️ 导出备份</div>' +
          '<div class="hint" style="margin-bottom:10px">下载一个 JSON 文件，包含全部书架、记录、录音。建议存到网盘或 U 盘。</div>' +
          '<button class="btn btn-primary" data-act="doExport">导出备份文件</button>' +
        '</div>' +
        '<div style="background:var(--bg-soft);border-radius:14px;padding:14px 16px">' +
          '<div style="font-weight:680;font-size:14px;margin-bottom:6px">⬆️ 恢复 / 导入</div>' +
          '<div class="hint" style="margin-bottom:10px">从备份文件恢复。「合并」会保留现有数据并追加；「覆盖」会清空后再导入。</div>' +
          '<div class="row">' +
            '<button class="btn" data-act="doImport" data-mode="merge">合并导入</button>' +
            '<button class="btn btn-danger" data-act="doImport" data-mode="replace">覆盖导入</button>' +
          '</div>' +
        '</div>' +
      '</div>' +

      '<input type="file" id="impFile" accept="application/json,.json" style="display:none">' +

      '<div class="hr"></div>' +
      '<div class="row">' +
        '<div style="flex:1;min-width:0;font-size:12.5px;color:var(--muted);line-height:1.7">' +
          '数据存放在浏览器的 localStorage 里，<b>只在这台电脑、这个浏览器上</b>。' +
          '清理浏览器数据、用无痕模式、换浏览器或换电脑都会看不到之前的记录——所以定期导出很重要。' +
        '</div>' +
        '<button class="btn btn-danger btn-sm" data-act="doReset">清空所有数据</button>' +
      '</div>' +
    '</div>' +

    '<div class="card">' +
      '<div class="card-hd"><div><div class="card-title"><span class="ico">📖</span>使用说明</div>' +
      '<div class="card-sub">给家长的三分钟上手</div></div></div>' +
      '<div style="font-size:13px;line-height:1.9;color:var(--ink-2)">' +
        '<b>1. 先录书。</b>「我的书架」→「批量导入」，一行一本把家里的 RAZ 录进去；零散绘本用「经典书单」勾选。<br>' +
        '<b>2. 每天只看「今日任务」。</b>做一项点一下，做完 6 项有额外奖励。任务会自动按复习节奏推荐书。<br>' +
        '<b>3. 每读完一遍就点「读一遍」。</b>这是所有统计和推荐的基础 —— 读 3 遍的书比读 3 本新书更有价值。<br>' +
        '<b>4. 录音要用「启动（含录音）.bat」打开。</b>双击 html 直接打开时，部分浏览器不给麦克风权限。<br>' +
        '<b>5. 每周导出一次备份。</b>在「设置备份」里点一下就行。' +
      '</div>' +
    '</div>' +

    '<div class="card" style="text-align:center;color:var(--muted);font-size:12px">' +
      '英语学习中心 v' + DATA.appVersion + ' · 完全离线运行 · 不联网、不上传任何数据<br>' +
      'RAZ 级别对照参考 Learning A-Z 官方分级体系 · 各资源站点版权归原站所有' +
    '</div>' +

  '</div>';
}, function (root) {
  var inp = root.querySelector("#impFile");
  if (!inp) return;
  inp.addEventListener("change", function () {
    var f = inp.files && inp.files[0];
    var mode = ELS.ui._importMode || "merge";
    if (f) {
      if (mode === "replace" && !window.confirm("覆盖导入会清空当前所有数据，确定吗？\n\n建议先导出一份当前备份。")) {
        inp.value = "";
        return;
      }
      ELS.importFile(f, mode === "replace");
    }
    inp.value = "";
  });
});

/* ---------------- 动作 ---------------- */

ELS.act("pickAvatar", function (el) {
  var S = ELS.state;
  S.settings.avatar = el.getAttribute("data-avatar");
  ELS.commit();
});

ELS.act("saveSettings", function () {
  var S = ELS.state;
  var g = function (id) { var e = document.getElementById(id); return e ? e.value : ""; };
  var name = String(g("stName") || "").trim();
  if (!name) { ELS.toast("称呼不能为空"); return; }
  S.settings.name = name;
  S.settings.level = Logic.normalizeLevel(g("stLevel")) || "B";
  S.settings.targetLevel = Logic.normalizeLevel(g("stTarget")) || "G";
  S.settings.dailyMinutes = Number(g("stMin")) || 20;
  S.settings.minPerBook = Number(g("stPerBook")) || 10;
  ELS.commit();
  ELS.toast("设置已保存");
});

ELS.act("doExport", function () { ELS.exportJSON(); });

ELS.act("doImport", function (el) {
  ELS.ui._importMode = el.getAttribute("data-mode") || "merge";
  var inp = document.getElementById("impFile");
  if (inp) inp.click();
});

ELS.act("doReset", function () {
  if (!window.confirm("确定清空所有数据吗？\n\n书架、阅读记录、录音都会删除，且无法恢复。\n建议先导出一次备份。")) return;
  if (!window.confirm("再确认一次：真的要清空吗？")) return;
  ELS.resetAll();
});
