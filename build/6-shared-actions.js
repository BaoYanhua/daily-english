/* ============================================================================
 * 共享动作 —— 书本相关的操作，多个视图共用
 * ==========================================================================*/

ELS.act("logRead", function (el) {
  var S = ELS.state;
  var id = el.getAttribute("data-id");
  var min = Number(el.getAttribute("data-min"));
  ELS.logRead(id, isNaN(min) || !min ? (S.settings.minPerBook || 10) : min, "read");
});

ELS.act("listenBook", function (el) {
  ELS.logRead(el.getAttribute("data-id"), 3, "listen");
});

ELS.act("recBook", function (el) {
  var b = ELS.findBook(el.getAttribute("data-id"));
  if (!b) return;
  ELS.openRecorder({ label: "《" + b.title + "》", text: b.title, bookId: b.id });
});

ELS.act("speakText", function (el) {
  ELS.speak(el.getAttribute("data-word") || el.textContent, Number(el.getAttribute("data-rate")) || 0.82);
});

ELS.act("toggleMastered", function (el) {
  var b = ELS.findBook(el.getAttribute("data-id"));
  if (!b) return;
  b.mastered = !b.mastered;
  ELS.commit();
  ELS.toast(b.mastered ? "已标记为「已掌握」——很棒！" : "已取消「已掌握」标记");
});

ELS.act("delBook", function (el) {
  var id = el.getAttribute("data-id");
  var b = ELS.findBook(id);
  if (!b) return;
  var reads = Logic.readCountOf(ELS.state, id);
  var msg = "确定要删除《" + b.title + "》吗？" + (reads ? "（这本书已有 " + reads + " 条朗读记录，删掉后记录会失去关联）" : "");
  if (!window.confirm(msg)) return;
  var S = ELS.state;
  S.books = S.books.filter(function (x) { return x.id !== id; });
  if (S.settings.currentBook === id) S.settings.currentBook = "";
  ELS.commit();
  ELS.toast("已从书架移除");
});

ELS.act("sayWord", function (el) {
  var w = el.getAttribute("data-word");
  if (w) ELS.speak(w);
});

/* 拼读 / 高频词的掌握标记 */
ELS.act("delRec", function (el) {
  var id = el.getAttribute("data-id");
  if (!window.confirm("删除这条录音？删除后无法恢复。")) return;
  var S = ELS.state;
  S.recs = (S.recs || []).filter(function (r) { return r.id !== id; });
  ELS.save();
  var modal = document.getElementById("modal");
  var card = document.getElementById("modalCard");
  if (modal && modal.classList.contains("is-open") && card && typeof card._paintTakes === "function") {
    card._paintTakes();
  } else {
    ELS.render();
  }
  ELS.toast("已删除该录音");
});

ELS.act("toggleWord", function (el) {
  var S = ELS.state;
  var w = el.getAttribute("data-word");
  var bucket = el.getAttribute("data-bucket") || "phonicsWords";
  if (!w) return;
  if (!S[bucket]) S[bucket] = {};
  S[bucket][w] = !S[bucket][w];
  ELS.commit({ silent: true });
  // 只更新这一颗按钮，避免整页重绘导致滚动跳动
  var chips = document.querySelectorAll('[data-act="toggleWord"][data-word="' + w.replace(/"/g, '\\"') + '"]');
  for (var i = 0; i < chips.length; i++) {
    chips[i].classList.toggle("is-known", !!S[bucket][w]);
  }
  ELS.renderHeader();
});
