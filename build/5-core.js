/* ============================================================================
 * CORE —— 状态管理、存储、事件分发、录音、朗读、渲染调度
 * ==========================================================================*/
var ELS = (function () {
  "use strict";

  var KEY = "els_v1";
  var S = null;
  var storageOK = true;
  var VIEWS = {};
  var ACTIONS = {};
  var CHANGES = {};

  var ui = {
    view: "today",
    mapTab: "raz",
    selLevel: null,
    openStage: null,
    calY: 0,
    calM: 0,
    shelfFilter: "all",
    search: ""
  };

  var TITLES = {
    today:    ["今日任务", "把今天该做的事变少，才能坚持得久"],
    shelf:    ["我的书架", "每本书都记录读到第几遍 —— 重复才是关键"],
    catalog:  ["经典书单", "RAZ 平行书单：标记买过的，没买的就是补货清单"],
    vault:    ["资料库", "把网盘里的资料变成可分级的资源地图"],
    map:      ["资源地图", "RAZ 阶梯 / 动画 / 免费网站：知道下一步学什么"],
    phonics:  ["拼读闯关", "自然拼读 7 个阶段，每天 5 分钟就够了"],
    logs:     ["记录统计", "看看这个月到底读了多少、读得怎么样"],
    settings: ["设置备份", "数据保存在你自己的电脑上，记得定期导出"]
  };

  /* ---------------- 状态 ---------------- */
  function defaultState() {
    var t = Logic.todayKey();
    return {
      settings: {
        name: "小小读者",
        avatar: "🐰",
        level: "B",
        targetLevel: "G",
        dailyMinutes: 20,
        minPerBook: 10,
        startDate: t
      },
      books: [],
      logs: [],
      days: {},
      phonics: {},
      phonicsWords: {},
      sight: {},
      recs: [],
      checklist: {},
      ebookLinks: {},
      vault: { items: [], updatedAt: "" },
      meta: { createdAt: new Date().toISOString(), lastExport: null }
    };
  }

  function migrate(raw) {
    var d = defaultState();
    if (!raw || typeof raw !== "object") return d;
    var s = raw.data && raw.data.books ? raw.data : raw;
    d.settings = Object.assign({}, d.settings, s.settings || {});
    d.books = Array.isArray(s.books) ? s.books : [];
    d.logs = Array.isArray(s.logs) ? s.logs : [];
    d.days = (s.days && typeof s.days === "object") ? s.days : {};
    d.phonics = (s.phonics && typeof s.phonics === "object") ? s.phonics : {};
    d.phonicsWords = (s.phonicsWords && typeof s.phonicsWords === "object") ? s.phonicsWords : {};
    d.sight = (s.sight && typeof s.sight === "object") ? s.sight : {};
    d.recs = Array.isArray(s.recs) ? s.recs : [];
    d.checklist = (s.checklist && typeof s.checklist === "object" && !Array.isArray(s.checklist)) ? s.checklist : {};
    d.ebookLinks = (s.ebookLinks && typeof s.ebookLinks === "object" && !Array.isArray(s.ebookLinks)) ? s.ebookLinks : {};
    var vin = (s.vault && Array.isArray(s.vault.items)) ? s.vault.items : [];
    d.vault = {
      items: vin.slice(0, 8000).map(function (r) {
        return {
          path: r && r.path ? String(r.path) : "",
          name: r && r.name ? String(r.name) : "",
          ext: r && r.ext ? String(r.ext) : "",
          kind: r && r.kind ? String(r.kind) : "other",
          cat: r && r.cat ? String(r.cat) : "other",
          level: r && r.level ? String(r.level) : ""
        };
      }),
      updatedAt: (s.vault && s.vault.updatedAt) ? String(s.vault.updatedAt) : ""
    };
    d.meta = Object.assign({}, d.meta, s.meta || {});
    // 清洗书籍字段，防止导入脏数据导致渲染异常
    d.books = d.books.filter(function (b) { return b && b.id && b.title; }).map(function (b) {
      return {
        id: String(b.id),
        title: String(b.title),
        author: b.author ? String(b.author) : "",
        level: Logic.normalizeLevel(b.level) || "B",
        group: b.group === "经典" ? "经典" : (b.group || "RAZ"),
        targetReads: Math.max(1, Number(b.targetReads) || 3),
        mastered: !!b.mastered,
        note: b.note ? String(b.note) : "",
        addedAt: b.addedAt || Logic.todayKey(),
        catalogId: b.catalogId ? String(b.catalogId) : ""
      };
    });
    d.logs = d.logs.filter(function (l) {
      return l && l.id && l.date && l.bookId;
    });
    return d;
  }

  function load() {
    try {
      var raw = localStorage.getItem(KEY);
      if (!raw) return defaultState();
      return migrate(JSON.parse(raw));
    } catch (e) {
      storageOK = false;
      return defaultState();
    }
  }

  var saveTimer = null;
  function save() {
    if (saveTimer) clearTimeout(saveTimer);
    saveTimer = setTimeout(function () {
      try {
        localStorage.setItem(KEY, JSON.stringify(S));
        storageOK = true;
      } catch (e) {
        storageOK = false;
        toast(e && e.name === "QuotaExceededError"
          ? "本地存储满了：请先导出备份，再删掉一些旧录音"
          : "保存失败，数据可能不会保留");
      }
    }, 60);
  }

  function commit(opts) {
    save();
    if (!(opts && opts.silent)) render();
  }

  /* ---------------- DOM 工具 ---------------- */
  function h(html) {
    var d = document.createElement("div");
    d.innerHTML = String(html).trim();
    return d.firstElementChild;
  }

  var esc = Logic.escapeHtml;

  function $(sel, root) { return (root || document).querySelector(sel); }

  function toast(msg) {
    var el = $("#toast");
    if (!el) return;
    el.textContent = msg;
    el.classList.add("is-on");
    clearTimeout(toast._t);
    toast._t = setTimeout(function () { el.classList.remove("is-on"); }, 2000);
  }

  function openModal(html, opts) {
    var m = $("#modal"), c = $("#modalCard");
    c.innerHTML = html;
    m.classList.add("is-open");
    document.body.style.overflow = "hidden";
    if (opts && opts.mount) opts.mount(c);
    setTimeout(function () {
      var f = c.querySelector("[data-autofocus]");
      if (f && f.focus) f.focus();
    }, 30);
  }

  function closeModal() {
    var m = $("#modal");
    if (!m) return;
    cancelRecording();
    m.classList.remove("is-open");
    document.body.style.overflow = "";
    setTimeout(function () { $("#modalCard").innerHTML = ""; }, 200);
  }

  /* ---------------- 朗读（浏览器内置语音） ---------------- */
  var voiceCache = null;

  function refreshVoices() {
    if (!window.speechSynthesis) return;
    var vs = speechSynthesis.getVoices() || [];
    if (vs.length) voiceCache = vs;
  }

  function pickVoice() {
    var vs = voiceCache || (window.speechSynthesis ? speechSynthesis.getVoices() : []) || [];
    if (!vs.length) return null;
    var prefer = ["en-us", "en-gb", "en-au", "en"];
    var i, j, lang;
    for (i = 0; i < prefer.length; i++) {
      for (j = 0; j < vs.length; j++) {
        lang = String(vs[j].lang || "").replace("_", "-").toLowerCase();
        if (lang.indexOf(prefer[i]) === 0) return vs[j];
      }
    }
    for (j = 0; j < vs.length; j++) {
      if (String(vs[j].lang || "").toLowerCase().indexOf("en") === 0) return vs[j];
    }
    return null;
  }

  function speak(text, rate) {
    if (!text) return;
    if (!window.speechSynthesis) {
      toast("这个浏览器不支持朗读，建议用 Edge 或 Chrome 打开");
      return;
    }
    var clean = String(text)
      .replace(/→/g, " ")
      .replace(/[（(].*?[)）]/g, " ")
      .replace(/[：:]/g, " ")
      .replace(/\s+/g, " ")
      .trim();
    if (!clean) return;
    try {
      speechSynthesis.cancel();
      var u = new SpeechSynthesisUtterance(clean);
      u.lang = "en-US";
      u.rate = rate || 0.82;
      u.pitch = 1;
      var v = pickVoice();
      if (v) u.voice = v;
      speechSynthesis.speak(u);
    } catch (e) { /* 忽略 */ }
  }

  /* ---------------- 撒花 ---------------- */
  function confetti() {
    var cv = $("#confetti");
    if (!cv || !cv.getContext) return;
    var ctx = cv.getContext("2d");
    if (!ctx) return;
    var dpr = window.devicePixelRatio || 1;
    var W = window.innerWidth, H = window.innerHeight;
    cv.width = W * dpr; cv.height = H * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    var cols = ["#e9663f", "#2f9e7e", "#e2a021", "#4a7ec7", "#8a6fc4", "#d9628f"];
    var parts = [];
    for (var i = 0; i < 90; i++) {
      parts.push({
        x: W / 2 + (Math.random() - 0.5) * 200,
        y: H * 0.3 + Math.random() * 50,
        vx: (Math.random() - 0.5) * 10,
        vy: -Math.random() * 12 - 3,
        s: 4 + Math.random() * 6,
        r: Math.random() * 6.28,
        vr: (Math.random() - 0.5) * 0.3,
        c: cols[i % cols.length],
        life: 1
      });
    }
    function frame() {
      ctx.clearRect(0, 0, W, H);
      var alive = false;
      for (var k = 0; k < parts.length; k++) {
        var p = parts[k];
        p.vy += 0.34; p.x += p.vx; p.y += p.vy; p.r += p.vr; p.life -= 0.008;
        if (p.life <= 0) continue;
        alive = true;
        ctx.save();
        ctx.globalAlpha = Math.max(0, p.life);
        ctx.translate(p.x, p.y);
        ctx.rotate(p.r);
        ctx.fillStyle = p.c;
        ctx.fillRect(-p.s / 2, -p.s / 2, p.s, p.s * 0.62);
        ctx.restore();
      }
      if (alive) requestAnimationFrame(frame);
      else ctx.clearRect(0, 0, W, H);
    }
    requestAnimationFrame(frame);
  }

  /* ---------------- 录音 ---------------- */
  var REC = { mr: null, chunks: [], stream: null, startedAt: 0, timer: null, cancelled: false, epoch: 0 };

  function canRecord() {
    return !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia && window.MediaRecorder);
  }

  function recState() {
    return { recording: !!REC.mr && REC.mr.state === "recording", startedAt: REC.startedAt };
  }

  function stopTracks() {
    if (REC.stream) {
      try { REC.stream.getTracks().forEach(function (t) { t.stop(); }); } catch (e) { }
      REC.stream = null;
    }
    if (REC.timer) { clearInterval(REC.timer); REC.timer = null; }
  }

  function startRecording(opts) {
    opts = opts || {};
    var onStart = opts.onStart;
    var onTick = opts.onTick;
    var onDone = opts.onDone || function () { };
    if (!canRecord()) {
      onDone(null, new Error("NO_SUPPORT"));
      return;
    }
    var epoch = REC.epoch; // 用于识别"这次启动是否已经作废"
    navigator.mediaDevices.getUserMedia({ audio: true }).then(function (stream) {
      if (REC.epoch !== epoch) {
        // 弹窗已关闭或已重新打开：立刻释放麦克风，绝不静默录音
        try { stream.getTracks().forEach(function (t) { t.stop(); }); } catch (e) { }
        return;
      }
      REC.stream = stream;
      REC.chunks = [];
      var mime = "";
      if (MediaRecorder.isTypeSupported && MediaRecorder.isTypeSupported("audio/webm;codecs=opus")) {
        mime = "audio/webm;codecs=opus";
      } else if (MediaRecorder.isTypeSupported && MediaRecorder.isTypeSupported("audio/webm")) {
        mime = "audio/webm";
      }
      var mr;
      try {
        mr = mime ? new MediaRecorder(stream, { mimeType: mime }) : new MediaRecorder(stream);
      } catch (e) {
        stopTracks();
        onDone(null, e);
        return;
      }
      REC.mr = mr;
      REC.startedAt = Date.now();
      mr.ondataavailable = function (e) {
        if (e.data && e.data.size) REC.chunks.push(e.data);
      };
      mr.onstop = function () {
        var wasCancelled = REC.cancelled;
        REC.cancelled = false;
        var type = mr.mimeType || "audio/webm";
        var blob = new Blob(REC.chunks, { type: type });
        var dur = Math.round((Date.now() - REC.startedAt) / 1000);
        stopTracks();
        REC.mr = null;
        if (wasCancelled) return; // 用户关掉了弹窗，丢弃这段录音
        var fr = new FileReader();
        fr.onload = function () {
          onDone({ data: fr.result, mime: type, dur: dur });
        };
        fr.onerror = function () { onDone(null, new Error("READ_FAIL")); };
        fr.readAsDataURL(blob);
      };
      mr.start();
      if (onStart) onStart();
      if (onTick) REC.timer = setInterval(onTick, 200);
    }).catch(function (err) {
      stopTracks();
      onDone(null, err);
    });
  }

  function stopRecording() {
    if (REC.mr && REC.mr.state === "recording") {
      try { REC.mr.stop(); } catch (e) { stopTracks(); }
    }
  }

  /* 关闭弹窗时调用：停掉麦克风并丢弃这段录音，避免麦克风一直占用 */
  function cancelRecording() {
    REC.epoch++; // 让"还在等授权"的那次启动作废，防止关窗后麦克风被悄悄打开
    if (!REC.mr) { stopTracks(); return; }
    REC.cancelled = true;
    try { REC.mr.stop(); } catch (e) { stopTracks(); REC.mr = null; }
  }

  /* ---------------- 录音弹窗 ---------------- */
  function openRecorder(opts) {
    var label = opts.label || "跟读练习";
    var text = opts.text || "";
    var bookId = opts.bookId || "";

    // 重新打开录音窗时，先作废上一次（可能还在等授权）的启动
    cancelRecording();

    if (!canRecord()) {
      openModal(
        '<div class="modal-hd"><div class="modal-title">录音功能不可用</div>' +
        '<button class="icon-btn" data-act="closeModal">✕</button></div>' +
        '<div class="note n-brand"><span class="ni">🎙️</span><div>' +
        '当前浏览器/打开方式没有给网页麦克风权限。你可以：<br><br>' +
        '① 用文件夹里的 <b>启动（含录音）.bat</b> 打开网站 —— 这是最稳的方式；<br>' +
        '② 或者先跳过录音，用「听标准发音 → 孩子跟读」也一样有效。' +
        '</div></div>'
      );
      return;
    }

    var html =
      '<div class="modal-hd">' +
        '<div><div class="modal-title">🎙️ 跟读录音</div>' +
        '<div class="modal-sub">' + esc(label) + ' · 录下来自己听，比家长纠正更有效</div></div>' +
        '<button class="icon-btn" data-act="closeModal">✕</button>' +
      '</div>' +
      '<div class="rec-stage">' +
        '<div class="rec-sentence">' + (text ? esc(text) : "读一本你喜欢的书吧") + '</div>' +
        '<div class="rec-timer" id="recTimer"></div>' +
        '<div class="row" style="justify-content:center;margin-top:12px">' +
          '<button class="btn btn-primary btn-lg" id="recBtn">🎙️ 开始录音</button>' +
          (text ? '<button class="btn" id="recSay">🔊 听标准发音</button>' : '') +
        '</div>' +
        '<div id="recHint" style="font-size:12px;color:var(--muted);margin-top:10px;line-height:1.6">' +
          '点「开始录音」，读完再点<b>同一个按钮</b>停止并保存。你只需要陪着，不用纠音。' +
        '</div>' +
      '</div>' +
      '<div id="recTakes" style="margin-top:16px"></div>';

    openModal(html, {
      mount: function (root) {
        var btn = root.querySelector("#recBtn");
        var hint = root.querySelector("#recHint");
        var takes = root.querySelector("#recTakes");
        var sayBtn = root.querySelector("#recSay");
        var timerEl = root.querySelector("#recTimer");

        if (sayBtn) sayBtn.addEventListener("click", function () { speak(text); });

        /* ---- 录音按钮的三种状态：空闲 / 正在开启 / 录音中 ----
         * 关键：录音开始后按钮必须保持「可点击」，否则用户找不到地方停止。 */
        var recording = false;

        function fmtSec(sec) {
          var m = Math.floor(sec / 60);
          var r = sec % 60;
          return m + ":" + (r < 10 ? "0" + r : r);
        }
        function btnIdle(text2) {
          recording = false;
          btn.disabled = false;
          btn.className = "btn btn-lg btn-primary";
          btn.textContent = text2 || "🎙️ 开始录音";
          timerEl.className = "rec-timer";
          timerEl.textContent = "";
        }
        function btnBusy(text2) {
          btn.disabled = true;
          btn.className = "btn btn-lg";
          btn.textContent = text2;
        }
        function btnLive() {
          recording = true;
          btn.disabled = false;
          btn.className = "btn btn-lg btn-danger";
          btn.textContent = "⏹ 停止并保存";
          timerEl.className = "rec-timer is-live";
          timerEl.textContent = "0:00";
        }

        function paintTakes() {
          var list = (S.recs || []).filter(function (r) { return r.label === label; }).slice(0, 6);
          if (!list.length) {
            takes.innerHTML = '<div class="empty" style="padding:18px"><span class="big">🎧</span>还没有录音</div>';
            return;
          }
          takes.innerHTML = '<div class="card-title" style="margin-bottom:8px">最近的录音</div>' +
            list.map(function (r) {
              return '<div class="rec-take">' +
                '<span class="badge badge-ok">' + esc(r.date) + '</span>' +
                '<span style="flex:1;min-width:0;color:var(--muted);font-size:12px">' + (r.dur || 0) + ' 秒</span>' +
                '<audio controls preload="none" src="' + r.data + '" style="height:32px;max-width:190px"></audio>' +
                '<button class="icon-btn" data-act="delRec" data-id="' + r.id + '" title="删除">🗑</button>' +
              '</div>';
            }).join("");
        }
        paintTakes();
        root._paintTakes = paintTakes;

        btn.addEventListener("click", function () {
          /* 录音中：同一个按钮就是「停止并保存」 */
          if (recording) {
            if (!REC.mr) { btnIdle("🎙️ 开始录音"); return; }
            btnBusy("正在保存…");
            hint.textContent = "正在保存这段录音…";
            stopRecording();
            return;
          }
          if (btn.disabled) return;

          btnBusy("正在开启麦克风…");
          hint.textContent = "如果浏览器弹出麦克风授权，请点「允许」。";

          startRecording({
            onStart: function () {
              btnLive();
              hint.innerHTML = "<b>正在录音。</b>读完点上面红色的「⏹ 停止并保存」。";
            },
            onTick: function () {
              var sec = Math.floor((Date.now() - REC.startedAt) / 1000);
              timerEl.textContent = fmtSec(sec);
            },
            onDone: function (result, err) {
              if (err) {
                btnIdle("🎙️ 重新录音");
                if (err.name === "NotAllowedError" || err.name === "SecurityError" || err.name === "NotReadableError") {
                  hint.innerHTML = "麦克风被拒绝了或无法使用。点地址栏的 🔒 图标允许麦克风；或者用文件夹里的「启动（含录音）.bat」打开网站。";
                } else if (err.message === "NO_SUPPORT") {
                  hint.innerHTML = "这个浏览器不支持录音，建议用 Edge 或 Chrome 打开。";
                } else {
                  hint.innerHTML = "录音失败：" + (err.message ? esc(err.message) : "未知原因");
                }
                return;
              }
              btnIdle("🎙️ 再录一遍");
              hint.innerHTML = "录好了 👇 点下面的播放听一下，自己也听听和刚才有什么不一样。";
              var rec = {
                id: Logic.uid("rec"),
                date: Logic.todayKey(),
                label: label,
                bookId: bookId,
                mime: result.mime,
                dur: result.dur,
                data: result.data
              };
              var pushed = Logic.pushRec(S.recs, rec);
              S.recs = pushed.list;
              if (pushed.dropped > 0) toast("录音太多，最早的 " + pushed.dropped + " 条已自动清理");
              // 录音完成即完成"跟读录音"任务
              ensureDay(Logic.todayKey()).done.speak = true;
              commit();
              paintTakes();
              toast("录音已保存 ⭐ 跟读任务完成");
            }
          });
        });
      }
    });
  }

  /* ---------------- 业务动作 ---------------- */
  function findBook(id) {
    for (var i = 0; i < S.books.length; i++) if (S.books[i].id === id) return S.books[i];
    return null;
  }

  function ensureDay(k) {
    if (!S.days[k]) S.days[k] = { done: {} };
    if (!S.days[k].done) S.days[k].done = {};
    return S.days[k];
  }

  function logRead(bookId, minutes, kind) {
    var b = findBook(bookId);
    if (!b) return;
    var k = Logic.todayKey();
    var wasAll = Logic.allTasksDone(S, k);
    S.logs.push({
      id: Logic.uid("log"),
      date: k,
      bookId: b.id,
      title: b.title,
      level: b.level,
      kind: kind || "read",
      minutes: minutes == null ? (S.settings.minPerBook || 10) : minutes
    });
    if ((kind || "read") === "read") {
      ensureDay(k).done.read = true;
      var nowAll = Logic.allTasksDone(S, k);
      commit();
      if (nowAll && !wasAll) { confetti(); toast("今天全部完成！额外 +2 星 🎉"); }
      else toast("已记录第 " + Logic.readCountOf(S, b.id) + " 遍 ⭐");
    } else {
      ensureDay(k).done.listen = true;
      commit();
      toast("已记录听读 ⭐");
    }
  }

  function toggleTask(id) {
    var k = Logic.todayKey();
    var d = ensureDay(k);
    var wasAll = Logic.allTasksDone(S, k);
    d.done[id] = !d.done[id];
    var nowAll = Logic.allTasksDone(S, k);
    commit();
    if (d.done[id]) {
      if (nowAll && !wasAll) { confetti(); toast("今天全部完成！额外 +2 星 🎉"); }
      else toast("+1 星 ⭐");
    }
  }

  /* ---------------- 导出 / 导入 ---------------- */
  function exportJSON() {
    var payload = Logic.exportPayload(S);
    S.meta.lastExport = new Date().toISOString();
    payload.data = S;
    try {
      var blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
      var a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = "英语学习中心-备份-" + Logic.todayKey() + ".json";
      document.body.appendChild(a);
      a.click();
      setTimeout(function () {
        URL.revokeObjectURL(a.href);
        if (a.parentNode) a.parentNode.removeChild(a);
      }, 1500);
      toast("备份已下载，建议存到网盘");
    } catch (e) {
      toast("导出失败：" + (e.message || "未知原因"));
    }
    save();
    render();
  }

  function importFile(file, replace) {
    if (!file) return;
    var fr = new FileReader();
    fr.onload = function () {
      var obj;
      try { obj = JSON.parse(fr.result); }
      catch (e) { toast("这个文件不是有效的 JSON"); return; }
      var v = Logic.validateImport(obj);
      if (!v.ok) { toast("导入失败：" + v.msg); return; }
      var incoming = migrate(v.data);
      if (replace) {
        S = incoming;
      } else {
        // 合并：书籍按标题去重，logs 按 id 去重
        var have = {};
        S.books.forEach(function (b) { have[b.title.toLowerCase()] = 1; });
        incoming.books.forEach(function (b) {
          if (!have[b.title.toLowerCase()]) S.books.push(b);
        });
        var lids = {};
        S.logs.forEach(function (l) { lids[l.id] = 1; });
        incoming.logs.forEach(function (l) { if (!lids[l.id]) S.logs.push(l); });
        Object.keys(incoming.days).forEach(function (k) {
          if (!S.days[k]) { S.days[k] = incoming.days[k]; return; }
          var d = ensureDay(k);
          Object.keys(incoming.days[k].done || {}).forEach(function (t) {
            if (incoming.days[k].done[t]) d.done[t] = true;
          });
        });
      }
      save();
      render();
      closeModal();
      toast(replace ? "已用备份覆盖当前数据" : "已合并导入");
    };
    fr.onerror = function () { toast("读取文件失败"); };
    fr.readAsText(file);
  }

  function resetAll() {
    S = defaultState();
    save();
    render();
    closeModal();
    toast("已清空，重新开始");
  }

  /* ---------------- 渲染 ---------------- */
  function register(name, htmlFn, afterFn) {
    VIEWS[name] = { html: htmlFn, after: afterFn };
  }

  function act(name, fn) { ACTIONS[name] = fn; }

  function renderHeader() {
    var st = Logic.stats(S);
    var s = S.settings;
    var set = function (id, val) {
      var el = document.getElementById(id);
      if (el) el.textContent = val;
    };
    set("kidName", s.name || "小小读者");
    set("kidAvatar", s.avatar || "🐰");
    set("kidLevel", Logic.levelLabel(s.level));
    set("kidStreak", "🔥 " + st.streak + " 天");
    set("kidStars", "⭐ " + st.stars);
    set("kidBooks", "📚 " + st.uniqueBooks);
    set("chipStars", "⭐ " + st.stars);
    set("chipStreak", "🔥 " + st.streak + " 天");
    set("chipToday", "⏱ " + (Logic.minutesOfDay(S, Logic.todayKey()) || 0) + " 分钟");

    var t = TITLES[ui.view] || TITLES.today;
    var tEl = document.getElementById("viewTitle");
    var sEl = document.getElementById("viewSub");
    if (tEl) tEl.textContent = t[0];
    if (sEl) sEl.textContent = t[1];
  }

  function render() {
    renderHeader();
    var root = document.getElementById("view-" + ui.view);
    var def = VIEWS[ui.view];
    if (root && def) {
      root.innerHTML = typeof def.html === "function" ? def.html() : def.html;
      if (typeof def.after === "function") {
        try { def.after(root); } catch (e) { /* 视图副作用失败不影响主流程 */ }
      }
    }
    var viewEls = document.querySelectorAll(".view");
    for (var i = 0; i < viewEls.length; i++) {
      viewEls[i].classList.toggle("is-active", viewEls[i].getAttribute("data-view") === ui.view);
    }
    var navEls = document.querySelectorAll(".nav-item");
    for (var j = 0; j < navEls.length; j++) {
      navEls[j].classList.toggle("is-active", navEls[j].getAttribute("data-view") === ui.view);
    }
    renderStorageBanner();
  }

  function renderStorageBanner() {
    var main = document.querySelector(".main");
    if (!main) return;
    var exist = document.getElementById("storageBanner");
    if (storageOK) {
      if (exist && exist.parentNode) exist.parentNode.removeChild(exist);
      else if (exist && exist.remove) exist.remove();
      return;
    }
    if (exist) return;
    var b = h(
      '<div class="note n-brand" id="storageBanner" style="margin-bottom:4px"><span class="ni">⚠️</span>' +
      '<div><b>数据无法保存到本机。</b>有可能是浏览器禁用了本地存储，或空间已满。' +
      '请立刻到「设置备份」导出一次 JSON 备份；也可以用「启动（含录音）.bat」打开网站重试。</div></div>'
    );
    var views = document.getElementById("views");
    main.insertBefore(b, views);
  }

  function go(name) {
    if (!VIEWS[name]) return;
    ui.view = name;
    window.scrollTo({ top: 0, behavior: "smooth" });
    render();
  }

  /* ---------------- 事件分发 ---------------- */
  function bindEvents() {
    document.addEventListener("click", function (e) {
      var t = e.target;
      if (!t || !t.closest) return;
      var btn = t.closest("[data-act]");
      if (!btn) return;
      var name = btn.getAttribute("data-act");
      var fn = ACTIONS[name];
      if (fn) {
        e.preventDefault();
        try { fn(btn, e); } catch (err) {
          console.error(err);
          toast("操作出错：" + (err.message || "未知原因"));
        }
      }
    });

    document.addEventListener("change", function (e) {
      var t = e.target;
      if (!t || !t.closest) return;
      var el = t.closest("[data-chg]");
      if (!el) return;
      var name = el.getAttribute("data-chg");
      var fn = CHANGES[name];
      if (fn) {
        try { fn(el, e); } catch (err) { console.error(err); }
      }
    });

    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape") closeModal();
    });

    var modal = document.getElementById("modal");
    if (modal) {
      modal.addEventListener("mousedown", function (e) {
        if (e.target === modal) closeModal();
      });
    }

    ACTIONS.closeModal = function () { closeModal(); };

    var navs = document.querySelectorAll(".nav-item");
    for (var i = 0; i < navs.length; i++) {
      (function (b) {
        b.addEventListener("click", function () { go(b.getAttribute("data-view")); });
      })(navs[i]);
    }

    var ql = document.getElementById("btnQuickLog");
    if (ql) ql.addEventListener("click", function () {
      if (ACTIONS.quickLog) ACTIONS.quickLog();
    });

    if (window.speechSynthesis) {
      refreshVoices();
      try { speechSynthesis.onvoiceschanged = refreshVoices; } catch (e) { }
    }
  }

  function onChange(name, fn) { CHANGES[name] = fn; }

  /* ---------------- 启动 ---------------- */
  function start() {
    S = load();
    if (storageOK) save();
    var now = new Date();
    ui.calY = now.getFullYear();
    ui.calM = now.getMonth();
    ui.selLevel = S.settings.level || "B";
    bindEvents();
    render();
    if (!S.books.length) {
      setTimeout(function () {
        toast("先到「我的书架」把家里的书录进来，今日任务才有内容推荐 🙂");
      }, 900);
    }
  }

  return {
    get state() { return S; },
    ui: ui,
    start: start,
    render: render,
    renderHeader: renderHeader,
    go: go,
    commit: commit,
    save: save,
    register: register,
    act: act,
    onChange: onChange,
    actions: ACTIONS,
    h: h,
    esc: esc,
    toast: toast,
    openModal: openModal,
    closeModal: closeModal,
    speak: speak,
    confetti: confetti,
    findBook: findBook,
    ensureDay: ensureDay,
    logRead: logRead,
    toggleTask: toggleTask,
    exportJSON: exportJSON,
    importFile: importFile,
    resetAll: resetAll,
    canRecord: canRecord,
    openRecorder: openRecorder,
    recState: recState,
    startRecording: startRecording,
    stopRecording: stopRecording,
    storageOK: function () { return storageOK; }
  };
})();
