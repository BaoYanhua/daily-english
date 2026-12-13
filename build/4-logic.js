/* ============================================================================
 * LOGIC —— 纯函数层：不依赖 DOM，可在 Node 中直接加载并测试
 * ==========================================================================*/
var Logic = (function () {

  /* ---------------- 日期 ---------------- */
  function pad(n) { return n < 10 ? "0" + n : "" + n; }

  function todayKey(d) {
    d = d || new Date();
    return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate());
  }

  function parseKey(k) {
    var p = String(k || "").split("-");
    return new Date(Number(p[0]), Number(p[1]) - 1, Number(p[2]));
  }

  function addDays(d, n) {
    var x = new Date(d.getTime());
    x.setDate(x.getDate() + n);
    return x;
  }

  function addDaysKey(k, n) { return todayKey(addDays(parseKey(k), n)); }

  function diffDays(aKey, bKey) {
    var a = parseKey(aKey), b = parseKey(bKey);
    a.setHours(0, 0, 0, 0); b.setHours(0, 0, 0, 0);
    return Math.round((b.getTime() - a.getTime()) / 86400000);
  }

  var WD = ["日", "一", "二", "三", "四", "五", "六"];

  function weekdayCN(k) { return "周" + WD[parseKey(k).getDay()]; }

  function fmtMD(k) {
    var d = parseKey(k);
    return (d.getMonth() + 1) + "月" + d.getDate() + "日";
  }

  function fmtMDW(k) { return fmtMD(k) + " " + weekdayCN(k); }

  function fmtFull(k) {
    var d = parseKey(k);
    return d.getFullYear() + "年" + (d.getMonth() + 1) + "月" + d.getDate() + "日";
  }

  /* ---------------- 杂项 ---------------- */
  var uidSeq = 0;
  function uid(prefix) {
    uidSeq++;
    return (prefix || "id") + "_" + Date.now().toString(36) + "_" + uidSeq.toString(36);
  }

  function clamp(n, lo, hi) { return Math.max(lo, Math.min(hi, n)); }

  function escapeHtml(s) {
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  }

  function sum(arr) {
    var t = 0;
    for (var i = 0; i < arr.length; i++) t += (arr[i] || 0);
    return t;
  }

  /* ---------------- RAZ 级别 ---------------- */
  function razIndex(code) {
    var list = DATA.raz;
    for (var i = 0; i < list.length; i++) {
      if (list[i].c.toLowerCase() === String(code || "").toLowerCase()) return i;
    }
    return -1;
  }

  function razAt(i) { return DATA.raz[clamp(i, 0, DATA.raz.length - 1)]; }

  function razByCode(code) {
    var i = razIndex(code);
    return i < 0 ? null : DATA.raz[i];
  }

  function levelLabel(code) { return "RAZ " + String(code || "B").toUpperCase(); }

  /* 归一化级别写法：'b' / 'B' / 'raz b' / '1' → 'B' 或 'lv1' */
  function normalizeLevel(raw) {
    var s = String(raw == null ? "" : raw).trim();
    if (!s) return "";
    var m = s.match(/^(?:raz[-\s]*)?(aa|z1|z2|[a-z])$/i);
    if (m) {
      var c = m[1].toUpperCase();
      if (c === "AA") return "aa";
      return c;
    }
    m = s.match(/^(?:lv|level|l)?\s*([1-4])$/i);
    if (m) return "lv" + m[1];
    return s;
  }

  /* ---------------- 阅读记录（logs 是唯一事实来源） ---------------- */
  function logsOf(state) {
    if (!state || !Array.isArray(state.logs)) return [];
    return state.logs;
  }

  function readingLogs(state) {
    return logsOf(state).filter(function (l) { return l.kind !== "listen"; });
  }

  function readCountOf(state, bookId) {
    return readingLogs(state).filter(function (l) { return l.bookId === bookId; }).length;
  }

  function lastReadOf(state, bookId) {
    var dates = readingLogs(state)
      .filter(function (l) { return l.bookId === bookId; })
      .map(function (l) { return l.date; })
      .sort();
    return dates.length ? dates[dates.length - 1] : null;
  }

  function lastListenOf(state, bookId) {
    var dates = logsOf(state)
      .filter(function (l) { return l.bookId === bookId && l.kind === "listen"; })
      .map(function (l) { return l.date; })
      .sort();
    return dates.length ? dates[dates.length - 1] : null;
  }

  /* ---------------- 间隔复习 ---------------- */
  var REVIEW_GAPS = [1, 2, 4, 8, 16, 30];

  function nextReviewOf(state, book) {
    var reads = readCountOf(state, book.id);
    if (reads <= 0) return null;
    var last = lastReadOf(state, book.id);
    if (!last) return null;
    var gap = REVIEW_GAPS[clamp(reads - 1, 0, REVIEW_GAPS.length - 1)];
    return addDaysKey(last, gap);
  }

  function isReviewDue(state, book, refKey) {
    if (book.mastered) return false;
    var next = nextReviewOf(state, book);
    if (!next) return false;
    return diffDays(next, refKey || todayKey()) >= 0;
  }

  function daysOverdue(state, book, refKey) {
    var next = nextReviewOf(state, book);
    if (!next) return 0;
    return Math.max(0, diffDays(next, refKey || todayKey()));
  }

  /* ---------------- 书的状态 ---------------- */
  function bookStatus(state, book, refKey) {
    if (book.mastered) return "mastered";
    var reads = readCountOf(state, book.id);
    if (reads === 0) return "new";
    if (isReviewDue(state, book, refKey)) return "due";
    var target = book.targetReads || 3;
    if (reads >= target) return "solid";
    return "learning";
  }

  var STATUS_META = {
    new:      { label: "未开始", cls: "badge" },
    learning: { label: "在学",   cls: "badge badge-info" },
    due:      { label: "该复习", cls: "badge badge-warn" },
    solid:    { label: "巩固中", cls: "badge badge-ok" },
    mastered: { label: "已掌握", cls: "badge badge-purple" }
  };

  function statusMeta(s) { return STATUS_META[s] || STATUS_META.new; }

  /* ---------------- 天数 / 星星 ---------------- */
  function dayOf(state, key) {
    if (!state.days) state.days = {};
    return state.days[key] || null;
  }

  function taskDoneCount(state, key) {
    var d = dayOf(state, key);
    if (!d || !d.done) return 0;
    var n = 0;
    for (var k in d.done) { if (d.done[k]) n++; }
    return n;
  }

  function allTasksDone(state, key) {
    return taskDoneCount(state, key) >= DATA.taskTemplates.length;
  }

  function starsOfDay(state, key) {
    var n = taskDoneCount(state, key);
    if (allTasksDone(state, key) && n > 0) n += 2; // 全勤奖励 2 星
    // 当天每次完整朗读 +1 星
    var reads = logsOf(state).filter(function (l) {
      return l.date === key && l.kind !== "listen";
    }).length;
    return n + reads;
  }

  function totalStars(state) {
    var keys = {};
    var i;
    for (i = 0; i < logsOf(state).length; i++) keys[logsOf(state)[i].date] = 1;
    if (state.days) for (var k in state.days) keys[k] = 1;
    var t = 0;
    for (var d in keys) t += starsOfDay(state, d);
    return t;
  }

  function hasActivity(state, key) {
    if (taskDoneCount(state, key) > 0) return true;
    return logsOf(state).some(function (l) { return l.date === key; });
  }

  function streak(state, refKeyArg) {
    var ref = refKeyArg || todayKey();
    var cur = ref;
    if (!hasActivity(state, cur)) {
      cur = addDaysKey(cur, -1);
      if (!hasActivity(state, cur)) return 0;
    }
    var n = 0;
    while (hasActivity(state, cur) && n < 4000) {
      n++;
      cur = addDaysKey(cur, -1);
    }
    return n;
  }

  function minutesOfDay(state, key) {
    return sum(logsOf(state)
      .filter(function (l) { return l.date === key; })
      .map(function (l) { return l.minutes || 0; }));
  }

  /* ---------------- 统计汇总 ---------------- */
  function stats(state, refKeyArg) {
    var ref = refKeyArg || todayKey();
    var reads = readingLogs(state);
    var ids = {};
    reads.forEach(function (l) { ids[l.bookId] = 1; });
    var totalReads = reads.length;
    var unique = Object.keys(ids).length;
    var mins = sum(logsOf(state).map(function (l) { return l.minutes || 0; }));
    var last7 = 0, last30 = 0;
    reads.forEach(function (l) {
      var dd = diffDays(l.date, ref);
      if (dd >= 0 && dd < 7) last7++;
      if (dd >= 0 && dd < 30) last30++;
    });
    return {
      uniqueBooks: unique,
      totalReads: totalReads,
      minutes: mins,
      stars: totalStars(state),
      streak: streak(state, ref),
      last7Reads: last7,
      last30Reads: last30,
      activeDays: (state.days ? Object.keys(state.days).filter(function (k) {
        return taskDoneCount(state, k) > 0;
      }).length : 0),
      mastered: (state.books || []).filter(function (b) { return b.mastered; }).length,
      shelf: (state.books || []).length
    };
  }

  /* 最近 n 天每天朗读次数（用于柱状图） */
  function buckets(state, n, refKeyArg) {
    var ref = refKeyArg || todayKey();
    var out = [];
    for (var i = n - 1; i >= 0; i--) {
      var k = addDaysKey(ref, -i);
      var c = readingLogs(state).filter(function (l) { return l.date === k; }).length;
      out.push({ key: k, label: parseKey(k).getDate() + "", weekday: weekdayCN(k), count: c, isToday: k === ref });
    }
    return out;
  }

  /* 某月日历格子（0=空 1/2/3=活动强度） */
  function calendar(state, year, month0) {
    var first = new Date(year, month0, 1);
    var daysInMonth = new Date(year, month0 + 1, 0).getDate();
    var lead = first.getDay();
    var cells = [];
    var i;
    for (i = 0; i < lead; i++) cells.push({ blank: true });
    for (i = 1; i <= daysInMonth; i++) {
      var k = todayKey(new Date(year, month0, i));
      var n = readingLogs(state).filter(function (l) { return l.date === k; }).length;
      var t = taskDoneCount(state, k);
      var lv = 0;
      if (n >= 3) lv = 3; else if (n === 2) lv = 2; else if (n === 1) lv = 1;
      else if (t > 0) lv = 1;
      cells.push({ day: i, key: k, lv: lv, isToday: k === todayKey() });
    }
    return cells;
  }

  /* ---------------- 今日任务 ---------------- */
  function plan(state, keyArg) {
    var key = keyArg || todayKey();
    var d = dayOf(state, key);
    var done = (d && d.done) || {};
    return DATA.taskTemplates.map(function (t) {
      return {
        id: t.id, ico: t.ico, name: t.name, hint: t.hint,
        done: !!done[t.id]
      };
    });
  }

  function doneRatio(state, keyArg) {
    var p = plan(state, keyArg);
    var n = p.filter(function (t) { return t.done; }).length;
    return { done: n, total: p.length, pct: Math.round(n * 100 / p.length) };
  }

  /* ---------------- 选书建议 ---------------- */
  function suggestBooks(state, limit, refKeyArg) {
    var ref = refKeyArg || todayKey();
    var shelved = (state.books || []).slice();

    var due = shelved.filter(function (b) { return isReviewDue(state, b, ref); })
      .sort(function (a, b) { return daysOverdue(state, b, ref) - daysOverdue(state, a, ref); });

    var fresh = shelved.filter(function (b) {
      return !b.mastered && readCountOf(state, b.id) === 0;
    });

    // 同一级别优先
    var cur = normalizeLevel((state.settings && state.settings.level) || "B");
    fresh.sort(function (a, b) {
      var da = String(a.level) === cur ? -1 : 0;
      var db = String(b.level) === cur ? -1 : 0;
      if (da !== db) return da - db;
      return String(a.level).localeCompare(String(b.level));
    });

    var out = due.concat(fresh);
    var seen = {};
    out = out.filter(function (b) {
      if (seen[b.id]) return false;
      seen[b.id] = 1;
      return true;
    });
    return limit ? out.slice(0, limit) : out;
  }

  /* ---------------- 拼读 / 高频词进度 ---------------- */
  function phonicsStageState(state, id) {
    return (state.phonics && state.phonics[id]) || { done: false };
  }

  function phonicsStats(state) {
    var total = DATA.phonics.length;
    var done = DATA.phonics.filter(function (s) {
      return phonicsStageState(state, s.id).done;
    }).length;
    // 同一个词可能在多个阶段出现（如 fox 同时出现在字母音和 CVC），按唯一词计数避免进度虚高
    var uniq = {};
    DATA.phonics.forEach(function (s) {
      s.groups.forEach(function (g) {
        g.words.forEach(function (w) { uniq[w] = 1; });
      });
    });
    var all = Object.keys(uniq);
    var known = all.filter(function (w) { return state.phonicsWords && state.phonicsWords[w]; }).length;
    return {
      stages: total, stagesDone: done,
      wordsTotal: all.length, wordsKnown: known,
      pct: all.length ? Math.round(known * 100 / all.length) : 0
    };
  }

  function sightStats(state) {
    var all = DATA.sight.prePrimer.words.concat(DATA.sight.primer.words);
    var known = all.filter(function (w) { return state.sight && state.sight[w]; }).length;
    return { total: all.length, known: known, pct: Math.round(known * 100 / all.length) };
  }

  /* ---------------- 批量导入解析 ---------------- */
  /* 支持：
   *  "书名"
   *  "书名 | B"
   *  "B | 书名"
   *  "书名 | 1"        (经典绘本难度 1–4)
   */
  function parseBulk(text, defaultLevel) {
    var out = [];
    String(text || "").split(/\r?\n/).forEach(function (line) {
      var s = line.trim();
      if (!s) return;
      // 只去掉列表符号和 "1. " / "1)" 这类序号，避免误伤 "10 Little Rubber Ducks"
      s = s.replace(/^(?:[-*•]\s+|\d+\s*[.、)]\s*)/, "").trim();
      if (!s) return;
      var level = "";
      var title = s;
      if (s.indexOf("|") >= 0) {
        var parts = s.split("|").map(function (x) { return x.trim(); });
        var lvIdx = -1;
        for (var i = 0; i < parts.length; i++) {
          if (normalizeLevel(parts[i]).match(/^(aa|z1|z2|[a-z]|lv[1-4])$/i)) { lvIdx = i; break; }
        }
        if (lvIdx >= 0) {
          level = normalizeLevel(parts[lvIdx]);
          title = parts.filter(function (_, i2) { return i2 !== lvIdx; }).join(" ").trim();
        }
      }
      if (!title) return;
      out.push({ title: title, level: level || normalizeLevel(defaultLevel || "B") });
    });
    return out;
  }

  /* ---------------- 录音容量控制 ---------------- */
  var MAX_RECS = 40;
  var MAX_REC_BYTES = 3.2 * 1024 * 1024; // base64 字符数上限，约 3.2MB

  function pushRec(recs, rec) {
    var list = (recs || []).slice();
    list.unshift(rec);
    var total = 0;
    var keep = [];
    for (var i = 0; i < list.length; i++) {
      total += (list[i].data ? list[i].data.length : 0);
      if (i < MAX_RECS && total <= MAX_REC_BYTES) keep.push(list[i]);
    }
    return { list: keep, dropped: list.length - keep.length };
  }

  /* ---------------- 导出 ---------------- */
  function exportPayload(state) {
    return {
      app: "英语学习中心",
      appVersion: DATA.appVersion,
      schemaVersion: DATA.schemaVersion,
      exportedAt: new Date().toISOString(),
      data: state
    };
  }

  function validateImport(obj) {
    if (!obj || typeof obj !== "object") return { ok: false, msg: "文件内容不是有效的 JSON 对象" };
    var d = obj.data || obj;
    if (!d || typeof d !== "object") return { ok: false, msg: "找不到数据主体" };
    if (!Array.isArray(d.books)) return { ok: false, msg: "缺少 books 字段，不像是本网站导出的备份" };
    if (!Array.isArray(d.logs)) return { ok: false, msg: "缺少 logs 字段" };
    return { ok: true, data: d };
  }

  /* ---------------- 资料库：解析与分析 ---------------- */
  function normText(s) {
    return String(s == null ? "" : s).toLowerCase()
      .replace(/[\s\-_·,，。、《》〈〉()（）\[\]【】{}"'“”‘’!！?？:：;；+＋~～.]/g, "");
  }

  function detectResourceKind(ext, name) {
    var kinds = DATA.resourceRules.kinds;
    var e = String(ext || "").toLowerCase();
    var i, j;
    for (i = 0; i < kinds.length; i++) {
      for (j = 0; j < kinds[i].ext.length; j++) {
        if (kinds[i].ext[j] === e) return kinds[i].id;
      }
    }
    var n = String(name || "");
    if (/音频|朗读|录音/i.test(n)) return "audio";
    if (/视频|动画|合集/i.test(n)) return "video";
    if (/点读/i.test(n)) return "point";
    if (/电子书|扫描/i.test(n)) return "ebook";
    return "other";
  }

  function detectResourceCat(text) {
    var s = String(text || "").toLowerCase();
    var cats = DATA.resourceRules.categories;
    for (var i = 0; i < cats.length; i++) {
      if (!cats[i].kw.length) continue;
      for (var j = 0; j < cats[i].kw.length; j++) {
        if (s.indexOf(cats[i].kw[j]) >= 0) return cats[i].id;
      }
    }
    return "other";
  }

  function detectResourceLevel(text) {
    var s = String(text || "");
    var m = s.match(/raz[\s\-_]*([a-z]{1,2})(?![a-z])/i);
    if (m) {
      var t = m[1].toLowerCase();
      if (/^(aa|z1|z2|[a-j])$/.test(t)) return "RAZ " + t.toUpperCase();
    }
    m = s.match(/牛津树[^\d]{0,4}(\d{1,2})/i);
    if (!m) m = s.match(/oxford reading tree[^\d]{0,6}(\d{1,2})/i);
    if (!m) m = s.match(/\bort[\s\-_]*(\d{1,2})\b/i);
    if (m) return "ORT " + m[1];
    if (/海尼曼|heinemann/i.test(s)) {
      var g = s.match(/\b(gk|g1|g2)\b/i);
      if (g) return "海尼曼 " + g[1].toUpperCase();
    }
    return "";
  }

  /* 把一行行文件路径解析成结构化条目 */
  function parseResourceList(text, opts) {
    var max = (opts && opts.max) || 8000;
    var out = [];
    var seen = {};
    var lines = String(text || "").split(/\r?\n/);
    for (var i = 0; i < lines.length && out.length < max; i++) {
      var raw = lines[i].replace(/\t/g, " ").trim();
      if (!raw) continue;
      if (raw.charAt(0) === "#") continue;
      if (/^(卷|驱动器|directory|total|总计|所列文件|文件夹)/i.test(raw)) continue;
      var path = raw.replace(/^["']+|["']+$/g, "");
      var base = path.split(/[\\/]/).pop();
      if (!base) continue;
      if (/^(filelist\.txt|desktop\.ini|thumbs\.db)$/i.test(base)) continue;
      var dot = base.lastIndexOf(".");
      var ext = dot > 0 ? base.slice(dot + 1).toLowerCase() : "";
      if (/^(bat|cmd|lnk|exe|ini)$/.test(ext)) continue;
      var key = path.toLowerCase();
      if (seen[key]) continue;
      seen[key] = 1;
      out.push({
        path: path,
        name: dot > 0 ? base.slice(0, dot) : base,
        ext: ext,
        kind: detectResourceKind(ext, base),
        cat: detectResourceCat(path),
        level: detectResourceLevel(path)
      });
    }
    return out;
  }

  function vaultItems(state) {
    return (state && state.vault && Array.isArray(state.vault.items)) ? state.vault.items : [];
  }

  function vaultSummary(state) {
    var items = vaultItems(state);
    var byKind = {}, byCat = {}, byLevel = {};
    items.forEach(function (r) {
      byKind[r.kind] = (byKind[r.kind] || 0) + 1;
      byCat[r.cat] = (byCat[r.cat] || 0) + 1;
      if (r.level) byLevel[r.level] = (byLevel[r.level] || 0) + 1;
    });
    return {
      total: items.length,
      byKind: byKind, byCat: byCat, byLevel: byLevel,
      updatedAt: (state && state.vault && state.vault.updatedAt) || ""
    };
  }

  /* 看资料名里是否包含书单条目的名字 */
  function coverage(items, list, pickKeys) {
    var hay = items.map(function (r) { return normText(r.path || r.name); }).join("\u0001");
    var hit = [], miss = [];
    list.forEach(function (it) {
      var keys = pickKeys(it).filter(Boolean).map(normText).filter(function (k) { return k.length >= 2; });
      var found = false;
      for (var i = 0; i < keys.length && !found; i++) {
        if (hay.indexOf(keys[i]) >= 0) found = true;
      }
      (found ? hit : miss).push(it);
    });
    return { hit: hit, miss: miss };
  }

  function vaultAnalysis(state) {
    var items = vaultItems(state);
    // 去掉括号里的补充说明再匹配一次，提高命中率（如「小猪佩奇（前 4 季）」→「小猪佩奇」）
    var strip = function (s) { return String(s == null ? "" : s).replace(/[（(][^）)]*[）)]/g, "").trim(); };
    var catCov = coverage(items, DATA.parallel, function (it) { return [it.cn, strip(it.cn), it.en]; });
    var vidCov = coverage(items, DATA.videos, function (v) { return [v.name, strip(v.name), v.en]; });
    var audCov = coverage(items, DATA.audios, function (a) { return [a.name, strip(a.name), a.en]; });
    var razHave = {};
    items.forEach(function (r) {
      if (r.level && r.level.indexOf("RAZ ") === 0) {
        var code = r.level.slice(4).toLowerCase();
        razHave[code] = (razHave[code] || 0) + 1;
      }
    });
    var razCodes = DATA.raz.map(function (r) { return r.c; });
    var covered = razCodes.filter(function (c) { return razHave[c.toLowerCase()]; });
    return {
      total: items.length,
      catalog: catCov,
      videos: vidCov,
      audios: audCov,
      razHave: razHave,
      razCodes: razCodes,
      razCovered: covered.length
    };
  }

  return {
    pad: pad, todayKey: todayKey, parseKey: parseKey, addDays: addDays, addDaysKey: addDaysKey,
    diffDays: diffDays, weekdayCN: weekdayCN, fmtMD: fmtMD, fmtMDW: fmtMDW, fmtFull: fmtFull, WD: WD,
    uid: uid, clamp: clamp, escapeHtml: escapeHtml, sum: sum,
    razIndex: razIndex, razAt: razAt, razByCode: razByCode, levelLabel: levelLabel,
    normalizeLevel: normalizeLevel,
    logsOf: logsOf, readingLogs: readingLogs, readCountOf: readCountOf,
    lastReadOf: lastReadOf, lastListenOf: lastListenOf,
    REVIEW_GAPS: REVIEW_GAPS, nextReviewOf: nextReviewOf, isReviewDue: isReviewDue, daysOverdue: daysOverdue,
    bookStatus: bookStatus, statusMeta: statusMeta,
    dayOf: dayOf, taskDoneCount: taskDoneCount, allTasksDone: allTasksDone,
    starsOfDay: starsOfDay, totalStars: totalStars, hasActivity: hasActivity,
    streak: streak, minutesOfDay: minutesOfDay,
    stats: stats, buckets: buckets, calendar: calendar,
    plan: plan, doneRatio: doneRatio, suggestBooks: suggestBooks,
    phonicsStageState: phonicsStageState, phonicsStats: phonicsStats, sightStats: sightStats,
    parseBulk: parseBulk,
    MAX_RECS: MAX_RECS, pushRec: pushRec,
    normText: normText, parseResourceList: parseResourceList,
    detectResourceKind: detectResourceKind, detectResourceCat: detectResourceCat, detectResourceLevel: detectResourceLevel,
    vaultItems: vaultItems, vaultSummary: vaultSummary, vaultAnalysis: vaultAnalysis, coverage: coverage,
    exportPayload: exportPayload, validateImport: validateImport
  };
})();
