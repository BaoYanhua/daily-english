/* ============================================================================
 * 视图：拼读闯关
 * ==========================================================================*/

ELS.register("phonics", function () {
  var S = ELS.state;
  var esc = ELS.esc;
  var ps = Logic.phonicsStats(S);
  var open = ELS.ui.openStage;
  var curId = "";

  for (var i = 0; i < DATA.phonics.length; i++) {
    if (!Logic.phonicsStageState(S, DATA.phonics[i].id).done) { curId = DATA.phonics[i].id; break; }
  }

  var stageCards = DATA.phonics.map(function (st, idx) {
    var state = Logic.phonicsStageState(S, st.id);
    var isOpen = open === st.id;
    var wordCount = 0;
    var knownCount = 0;
    st.groups.forEach(function (g) {
      g.words.forEach(function (w) {
        wordCount++;
        if (S.phonicsWords && S.phonicsWords[w]) knownCount++;
      });
    });

    var groups = st.groups.map(function (g) {
      return '<div style="margin-bottom:13px">' +
        '<div style="font-size:12px;font-weight:700;color:var(--ink-2);margin-bottom:7px">' + esc(g.name) + '</div>' +
        '<div class="words">' +
          g.words.map(function (w) {
            var on = S.phonicsWords && S.phonicsWords[w];
            var isPhrase = w.indexOf("→") >= 0 || /[\u4e00-\u9fa5]/.test(w);
            var spoken = w.split("→").pop().trim();
            return '<span class="wchip ' + (on ? "is-known" : "") + '">' +
              '<button class="wchip-main" data-act="sayWord" data-word="' + esc(spoken) + '">' + esc(w) + '</button>' +
              (isPhrase ? '' : '<button class="wchip-tick" data-act="toggleWord" data-word="' + esc(w) + '" data-bucket="phonicsWords" title="标记已掌握">✓</button>') +
            '</span>';
          }).join("") +
        '</div>' +
      '</div>';
    }).join("");

    return '<div class="stage ' + (state.done ? "is-done" : "") + " " + (isOpen ? "is-open" : "") + '">' +
      '<button class="stage-hd" data-act="toggleStage" data-stage="' + st.id + '">' +
        '<span class="stage-num">' + (state.done ? "✓" : (idx + 1)) + '</span>' +
        '<span style="flex:1;min-width:0;text-align:left">' +
          '<span class="stage-name">' + esc(st.name) +
            (st.id === curId && !state.done ? ' <span class="badge badge-warn">当前建议</span>' : '') +
            ' <span class="badge badge-level">' + esc(st.raz) + '</span>' +
            '<small>' + esc(st.en) + ' · 已标记 ' + knownCount + ' / ' + wordCount + ' 个词</small>' +
          '</span>' +
        '</span>' +
        '<span style="color:var(--muted);font-size:13px">' + (isOpen ? "收起 ▲" : "展开 ▼") + '</span>' +
      '</button>' +
      '<div class="stage-body">' +
        '<div class="stage-tip"><b>目标：</b>' + esc(st.goal) + '<br><br><b>怎么做：</b>' + esc(st.tip) + '</div>' +
        groups +
        '<div class="row" style="margin-top:6px">' +
          '<button class="btn btn-sm btn-primary" data-act="flash" data-stage="' + st.id + '">🃏 抽词卡练 5 分钟</button>' +
          '<button class="btn btn-sm" data-act="startRecStage" data-stage="' + st.id + '">🎙️ 跟读录音</button>' +
          '<span class="spacer"></span>' +
          '<button class="btn btn-sm ' + (state.done ? "btn-green" : "") + '" data-act="toggleStageDone" data-stage="' + st.id + '">' +
            (state.done ? "✓ 已完成（点击取消）" : "标记本阶段完成") + '</button>' +
        '</div>' +
      '</div>' +
    '</div>';
  }).join("");

  var nextStage = DATA.phonics.filter(function (x) { return x.id === curId; })[0];

  return '<div class="stack">' +
    '<div class="grid g3">' +
      '<div class="kpi">' +
        '<div class="kpi-label">阶段进度</div>' +
        '<div class="kpi-num">' + ps.stagesDone + '<small>/ ' + ps.stages + '</small></div>' +
        '<div class="bar green" style="margin-top:8px"><i style="width:' + Math.round(ps.stagesDone * 100 / ps.stages) + '%"></i></div>' +
      '</div>' +
      '<div class="kpi k-green">' +
        '<div class="kpi-label">已掌握词卡</div>' +
        '<div class="kpi-num">' + ps.wordsKnown + '<small>个</small></div>' +
        '<div class="kpi-foot">词库共 ' + ps.wordsTotal + ' 个 · 点词卡边上的 ✓ 标记</div>' +
      '</div>' +
      '<div class="kpi k-gold">' +
        '<div class="kpi-label">现在该练</div>' +
        '<div class="kpi-num" style="font-size:19px">' + (nextStage ? ELS.esc(nextStage.name) : "全部完成 🎉") + '</div>' +
        '<div class="kpi-foot">' + (nextStage ? "对应 " + nextStage.raz : "可以开始练流利度了") + '</div>' +
      '</div>' +
    '</div>' +

    '<div class="note n-brand"><span class="ni">🔤</span><div>' +
      '<b>自然拼读的关键是「少量高频」，不是一次练很多。</b>每天 5 分钟，10 个词，比周末 30 分钟有效得多。' +
      '先让孩子听发音、跟着念，再让她自己拼——<b>c-a-t 慢慢连起来读成 cat</b>，这个过程叫混音，是拼读最核心的动作。' +
    '</div></div>' +

    '<div>' + stageCards + '</div>' +
  '</div>';
});

/* ---------------- 动作 ---------------- */

ELS.act("toggleStage", function (el) {
  var id = el.getAttribute("data-stage");
  ELS.ui.openStage = ELS.ui.openStage === id ? null : id;
  ELS.render();
});

ELS.act("toggleStageDone", function (el) {
  var S = ELS.state;
  var id = el.getAttribute("data-stage");
  if (!S.phonics[id]) S.phonics[id] = { done: false };
  S.phonics[id].done = !S.phonics[id].done;
  ELS.commit();
  ELS.toast(S.phonics[id].done ? "阶段已完成，继续下一关 ⭐" : "已取消完成标记");
});

ELS.act("startRecStage", function (el) {
  var id = el.getAttribute("data-stage");
  var st = DATA.phonics.filter(function (x) { return x.id === id; })[0];
  if (!st) return;
  var words = [];
  st.groups.forEach(function (g) {
    g.words.forEach(function (w) {
      var clean = w.split("→").pop().trim();
      if (/^[a-zA-Z' -]+$/.test(clean)) words.push(clean);
    });
  });
  var sample = words.slice(0, 6).join(", ");
  ELS.openRecorder({ label: "拼读 · " + st.name, text: sample || "cat, dog, sun" });
});

/* ---------------- 抽词卡闯关 ---------------- */
ELS.act("flash", function (el) {
  var id = el.getAttribute("data-stage");
  var st = DATA.phonics.filter(function (x) { return x.id === id; })[0];
  if (!st) return;

  var pool = [];
  st.groups.forEach(function (g) {
    g.words.forEach(function (w) {
      var clean = w.split("→").pop().trim();
      if (/^[a-zA-Z' -]+$/.test(clean) && clean.length <= 18) pool.push(clean);
    });
  });
  // 去重后打乱
  var seen = {};
  pool = pool.filter(function (w) { if (seen[w]) return false; seen[w] = 1; return true; });
  for (var i = pool.length - 1; i > 0; i--) {
    var j = Math.floor(Math.random() * (i + 1));
    var t = pool[i]; pool[i] = pool[j]; pool[j] = t;
  }
  if (!pool.length) { ELS.toast("这个阶段没有可抽的词卡"); return; }

  var idx = 0;

  ELS.openModal(
    '<div class="modal-hd"><div><div class="modal-title">🃏 抽词卡</div>' +
    '<div class="modal-sub">' + ELS.esc(st.name) + ' · 念不出来就点喇叭听</div></div>' +
    '<button class="icon-btn" data-act="closeModal">✕</button></div>' +
    '<div class="rec-stage" style="padding:26px 18px">' +
      '<div style="font-size:12px;color:var(--muted)" id="fcProg"></div>' +
      '<div id="fcWord" style="font-size:40px;font-weight:780;letter-spacing:1px;color:var(--brand-dark);margin:12px 0 4px;word-break:break-word"></div>' +
      '<div class="row" style="justify-content:center;margin-top:16px">' +
        '<button class="btn btn-lg" id="fcSay">🔊 听发音</button>' +
        '<button class="btn btn-lg btn-primary" id="fcNext">下一个 →</button>' +
      '</div>' +
      '<div style="font-size:11.5px;color:var(--muted);margin-top:12px">建议：一次抽 10–15 张就停，不要抽完。</div>' +
    '</div>',
    {
      mount: function (root) {
        var wEl = root.querySelector("#fcWord");
        var pEl = root.querySelector("#fcProg");
        function paint() {
          var w = pool[idx];
          wEl.textContent = w;
          pEl.textContent = (idx + 1) + " / " + pool.length;
          ELS.speak(w);
        }
        paint();
        root.querySelector("#fcSay").addEventListener("click", function () { ELS.speak(pool[idx]); });
        root.querySelector("#fcNext").addEventListener("click", function () {
          idx = (idx + 1) % pool.length;
          paint();
        });
        // 空格/回车也能下一个
        root._fcNext = function () { idx = (idx + 1) % pool.length; paint(); };
      }
    }
  );
});
