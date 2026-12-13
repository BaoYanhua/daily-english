/* ============================================================================
 * 视图：资源地图
 * ==========================================================================*/

ELS.register("map", function () {
  var S = ELS.state;
  var esc = ELS.esc;
  var ui = ELS.ui;
  var tab = ui.mapTab || "raz";

  var tabs = [
    ["raz", "RAZ 阶梯"],
    ["video", "动画清单"],
    ["audio", "音频清单"],
    ["ebook", "电子资源"],
    ["sites", "免费资源"],
    ["sight", "高频词"],
    ["tips", "家长锦囊"]
  ].map(function (t) {
    return '<button class="tab ' + (tab === t[0] ? "is-on" : "") + '" data-act="mapTab" data-tab="' + t[0] + '">' + t[1] + '</button>';
  }).join("");

  var body = "";
  if (tab === "raz") body = razTab(S, esc);
  else if (tab === "video") body = videoTab(S, esc);
  else if (tab === "audio") body = audioTab(S, esc);
  else if (tab === "ebook") body = ebookTab(S, esc);
  else if (tab === "sites") body = sitesTab(esc);
  else if (tab === "sight") body = sightTab(S, esc);
  else body = tipsTab(esc);

  return '<div class="stack">' +
    '<div class="tabbar">' + tabs + '</div>' +
    body +
  '</div>';
});

/* ---------------- RAZ 阶梯 ---------------- */
function razTab(S, esc) {
  var cur = Logic.normalizeLevel(S.settings.level || "B");
  var target = Logic.normalizeLevel(S.settings.targetLevel || "G");
  var ci = Logic.razIndex(cur);
  var ti = Logic.razIndex(target);
  var sel = Logic.normalizeLevel(ELS.ui.selLevel || cur);
  var si = Logic.razIndex(sel);
  // 兜底：级别值异常（例如导入了旧数据）时不至于整页空白
  if (ci < 0) { cur = "B"; ci = Logic.razIndex(cur); }
  if (ti < 0) { ti = ci; target = cur; }
  if (si < 0) { si = ci; sel = cur; }
  var lv = si >= 0 ? DATA.raz[si] : DATA.raz[0];

  var rungs = DATA.raz.map(function (r, i) {
    var cls = i < ci ? "past" : (i === ci ? "now" : "future");
    if (i === si) cls += " is-sel";
    if (i === ti) cls += " goal";
    return '<button class="rung ' + cls + '" data-act="pickLevel" data-level="' + r.c + '">' +
      '<span class="rc">' + esc(r.c.toUpperCase()) + '</span>' +
      '<span class="rw">' + esc(r.g) + ' 年级</span>' +
      (i === ti ? '<span style="position:absolute;top:-7px;right:-4px;font-size:11px">🎯</span>' : '') +
    '</button>';
  }).join("");

  var gap = ti > ci ? "还差 " + (ti - ci) + " 级" : (ti === ci ? "已经在目标级别" : "已经超过目标");

  return '<div class="card">' +
      '<div class="card-hd"><div><div class="card-title"><span class="ico">🪜</span>RAZ 分级阶梯</div>' +
      '<div class="card-sub">当前 <b style="color:var(--brand-dark)">' + esc(cur.toUpperCase()) + '</b> → 目标 <b>' + esc(target.toUpperCase()) + '</b> · ' + gap + '</div></div>' +
      '<span class="badge badge-level">共 29 级</span></div>' +
      '<div class="ladder">' + rungs + '</div>' +
      '<div class="note n-info" style="margin-top:6px"><span class="ni">🎯</span><div>' +
        '一年级的孩子如果现在能读 <b>B–C</b>，这一年读到 <b>F–G</b> 是很好的节奏。<b>不要跳级</b>：一本读不顺就退回半级，读得顺再进——卡顿会摧毁兴趣，比进度慢更糟。' +
      '</div></div>' +
    '</div>' +

    '<div class="card">' +
      '<div class="card-hd">' +
        '<div><div class="card-title"><span class="ico">📗</span>RAZ ' + esc(lv.c.toUpperCase()) + ' 级</div>' +
        '<div class="card-sub">相当于 ' + esc(lv.g) + ' 年级 · 蓝思 ' + esc(lv.lx) + ' · 每页 ' + esc(lv.w) + '</div></div>' +
        '<div class="row">' +
          '<button class="btn btn-sm ' + (lv.c === cur ? "btn-green" : "") + '" data-act="setLevel" data-kind="level" data-level="' + lv.c + '">' +
            (lv.c === cur ? "✓ 当前级别" : "设为当前级别") + '</button>' +
          '<button class="btn btn-sm" data-act="setLevel" data-kind="targetLevel" data-level="' + lv.c + '">设为目标</button>' +
        '</div>' +
      '</div>' +
      '<div class="grid g3">' +
        '<div style="background:var(--bg-soft);border-radius:13px;padding:11px 14px">' +
          '<div style="font-size:11.5px;color:var(--muted);font-weight:650">句式特点</div>' +
          '<div style="font-size:13.5px;margin-top:3px;line-height:1.6">' + esc(lv.s) + '</div></div>' +
        '<div style="background:var(--bg-soft);border-radius:13px;padding:11px 14px">' +
          '<div style="font-size:11.5px;color:var(--muted);font-weight:650">每页词数</div>' +
          '<div style="font-size:13.5px;margin-top:3px">' + esc(lv.w) + '</div></div>' +
        '<div style="background:var(--bg-soft);border-radius:13px;padding:11px 14px">' +
          '<div style="font-size:11.5px;color:var(--muted);font-weight:650">蓝思值参考</div>' +
          '<div style="font-size:13.5px;margin-top:3px">' + esc(lv.lx) + '</div></div>' +
      '</div>' +
      '<div class="note n-brand" style="margin-top:14px"><span class="ni">👨‍👩‍👧</span><div><b>家长要点：</b>' + esc(lv.t) + '</div></div>' +
      '<div class="hr"></div>' +
      '<div style="font-size:12px;color:var(--muted);line-height:1.7">' +
        '说明：级别、年级、蓝思值都来自 Learning A-Z 的官方对照表（参考值，不同版本略有差异）。' +
        '纸质 RAZ 每级通常有 80–100 本，<b>一个级别读 30–50 本</b>再往上走，比读完整级更实际。' +
      '</div>' +
    '</div>';
}

/* ---------------- 动画 / 音频共用小工具 ---------------- */
function mediaLinkUrl(l) {
  if (l.u) return l.u;
  if (l.s) return "https://www.ximalaya.com/search/" + encodeURIComponent(l.s);
  return "https://search.bilibili.com/all?keyword=" + encodeURIComponent(l.q || "");
}

function lvOf(id) {
  for (var i = 0; i < DATA.mediaLevels.length; i++) {
    if (DATA.mediaLevels[i].id === Number(id)) return DATA.mediaLevels[i];
  }
  return DATA.mediaLevels[0];
}

function lvChipsHtml(cur, actName, esc) {
  var out = ['<button class="tab ' + (cur === "all" ? "is-on" : "") + '" data-act="' + actName + '" data-lv="all">全部</button>'];
  DATA.mediaLevels.forEach(function (l) {
    out.push('<button class="tab ' + (String(cur) === String(l.id) ? "is-on" : "") + '" data-act="' + actName + '" data-lv="' + l.id + '">' +
      '<b>' + esc(l.code) + '</b> ' + esc(l.name) +
      ' <span style="opacity:.55;font-weight:500">' + esc(l.words) + '</span></button>');
  });
  return out.join("");
}

function mediaCard(m, esc) {
  var l = lvOf(m.lv);
  var bits = [];
  if (m.kind) bits.push(esc(m.kind));
  if (m.len) bits.push(esc(m.len));
  if (m.accent) bits.push(esc(m.accent));

  return '<div class="res">' +
    '<div class="res-ico" style="flex-direction:column;gap:0;font-size:11px;font-weight:780;line-height:1.2;color:var(--brand-dark)">' +
      '<span>' + esc(l.code) + '</span>' +
      '<span style="font-size:9px;font-weight:600;color:var(--muted)">' + esc(l.name) + '</span>' +
    '</div>' +
    '<div class="res-body">' +
      '<div class="res-name">' + esc(m.name) +
        (m.en ? ' <span style="font-size:11.5px;color:var(--muted);font-weight:500">' + esc(m.en) + '</span>' : '') +
        (m.src === "route" ? ' <span class="badge badge-purple">路线图</span>' : '') +
        ' <span class="badge badge-level">' + esc(l.raz) + '</span>' +
      '</div>' +
      '<div class="res-meta">' + bits.join(" · ") + '</div>' +
      '<div class="res-note"><b style="color:var(--ink)">为什么：</b>' + esc(m.why) + '</div>' +
      '<div class="res-note"><b style="color:var(--brand-dark)">怎么用：</b>' + esc(m.how) + '</div>' +
      '<div class="res-links">' +
        (m.links || []).map(function (lk) {
          return '<a class="btn btn-sm" href="' + esc(mediaLinkUrl(lk)) + '" target="_blank" rel="noopener noreferrer">🔗 ' + esc(lk.t) + '</a>';
        }).join("") +
      '</div>' +
    '</div>' +
  '</div>';
}

/* ---------------- 听力进阶路线（来自路线图） ---------------- */
function routeCard(esc) {
  var r = DATA.route;
  var stages = r.stages.map(function (s) {
    var items = s.items.map(function (it) {
      return '<div style="font-size:12px;color:var(--ink-2);line-height:1.75">' +
        '<b style="color:var(--ink)">' + esc(it.t) + '</b><br>' + esc(it.v.join("、")) +
      '</div>';
    }).join("");
    return '<div style="flex:none;width:246px;padding:14px;border-radius:16px;background:#fff;border:1px solid var(--line)">' +
      '<div style="display:flex;align-items:center;justify-content:space-between;gap:6px">' +
        '<span style="font-size:15px;font-weight:750">' + esc(s.stage) + '</span>' +
        '<span class="badge badge-level">' + esc(s.raz) + '</span>' +
      '</div>' +
      '<div style="font-size:11.5px;color:var(--brand-dark);font-weight:700;margin:2px 0 9px">' + esc(s.words) + '</div>' +
      items +
      '<div style="margin-top:10px;padding-top:9px;border-top:1px dashed var(--line-2);font-size:11.5px;color:var(--muted);line-height:1.65">' +
        '<b style="color:var(--ink-2)">方法</b><br>' + esc(s.method.join("；")) +
      '</div>' +
    '</div>';
  }).join("");

  return '<div class="card">' +
    '<div class="card-hd"><div><div class="card-title"><span class="ico">🧭</span>听力进阶路线</div>' +
    '<div class="card-sub">' + esc(r.source) + ' · ' + esc(r.principle) + '</div></div>' +
    '<span class="badge badge-purple">4 个阶段</span></div>' +
    '<div style="display:flex;gap:10px;overflow-x:auto;padding:2px 2px 8px">' + stages + '</div>' +
    '<div class="note n-info" style="margin-top:6px"><span class="ni">🔑</span><div>' +
      '这条路线的核心不是「看多少部」，而是<b>同一批材料滚很多遍</b>：一季动画看 2–3 遍、听 5–10 遍。' +
      '看得多但每部只看一遍，等于一直在原地起步。' +
    '</div></div>' +
  '</div>';
}

/* ---------------- 动画清单 ---------------- */
function videoTab(S, esc) {
  var cur = ELS.ui.videoLv || "all";
  var list = DATA.videos.filter(function (v) {
    return cur === "all" || String(v.lv) === String(cur);
  }).sort(function (a, b) { return a.lv - b.lv; });

  var cards = list.length
    ? list.map(function (v) { return mediaCard(v, esc); }).join("")
    : '<div class="empty"><span class="big">🔍</span>这个等级下暂时没有收录，换个等级看看。</div>';

  return '<div class="stack">' + routeCard(esc) +
    '<div class="card">' +
      '<div class="card-hd">' +
        '<div><div class="card-title"><span class="ico">📺</span>动画清单</div>' +
        '<div class="card-sub">按听力难度分了 5 级 —— 别让孩子在「看不懂」的动画里干耗</div></div>' +
        '<span class="badge">' + list.length + ' / ' + DATA.videos.length + ' 部</span>' +
      '</div>' +
      '<div class="tabbar" style="margin-bottom:16px">' + lvChipsHtml(cur, "videoLv", esc) + '</div>' +
      '<div class="stack" style="gap:10px">' + cards + '</div>' +
      '<div class="note" style="margin-top:14px"><span class="ni">💡</span><div>' +
        '<b>B 站搜索链接是最稳的入口。</b>国内网络能直接打开，在搜索框里换成别的动画名就行。' +
        '建议在 B 站建一个「孩子的英语」收藏夹，只放你筛过的内容，避免她自己乱点。' +
      '</div></div>' +
    '</div>' +
  '</div>';
}

/* ---------------- 音频清单 ---------------- */
function audioTab(S, esc) {
  var cur = ELS.ui.audioLv || "all";
  var list = DATA.audios.filter(function (a) {
    return cur === "all" || String(a.lv) === String(cur);
  }).sort(function (a, b) { return a.lv - b.lv; });

  var cards = list.length
    ? list.map(function (a) { return mediaCard(a, esc); }).join("")
    : '<div class="empty"><span class="big">🔍</span>这个等级下暂时没有收录，换个等级看看。</div>';

  return '<div class="stack">' +
    '<div class="card" style="background:linear-gradient(160deg,#fff8f2,#fdeee4);border-color:#f6dfd0">' +
      '<div class="card-hd"><div><div class="card-title"><span class="ico">🎧</span>裸听，才是听力的主战场</div>' +
      '<div class="card-sub">先看再听 → 反复滚 → 换下一批</div></div></div>' +
      '<div class="grid g3">' +
        '<div style="background:rgba(255,255,255,.75);border-radius:13px;padding:12px 14px">' +
          '<div style="font-size:13px;font-weight:700;margin-bottom:4px">① 先看，再听</div>' +
          '<div style="font-size:12.3px;color:var(--ink-2);line-height:1.7">同一集先看动画（看懂画面），再听这一集的音频。' +
          '孩子脑子里会回放画面，这才叫「可理解输入」。</div></div>' +
        '<div style="background:rgba(255,255,255,.75);border-radius:13px;padding:12px 14px">' +
          '<div style="font-size:13px;font-weight:700;margin-bottom:4px">② 一季滚 5–10 遍</div>' +
          '<div style="font-size:12.3px;color:var(--ink-2);line-height:1.7">看只做 2–3 遍，音频要听 5–10 遍。' +
          '重复到「下一句要说什么她都知道」，才算吃透。</div></div>' +
        '<div style="background:rgba(255,255,255,.75);border-radius:13px;padding:12px 14px">' +
          '<div style="font-size:13px;font-weight:700;margin-bottom:4px">③ 觉得简单了再晋级</div>' +
          '<div style="font-size:12.3px;color:var(--ink-2);line-height:1.7">判断标准：不看画面也能跟上大意。' +
          '跟不上就退回上一档，多滚两周，不要硬升。</div></div>' +
      '</div>' +
      '<div class="note n-brand" style="margin-top:12px"><span class="ni">🧠</span><div>' +
        '<b>裸听不是考试。</b>听不懂也要继续放着——靠的是重复和画面记忆，不是逐句翻译。' +
        '孩子玩玩具、吃饭、坐车时都可以放，一天 30 分钟比周末 3 小时有用。' +
      '</div></div>' +
    '</div>' +

    '<div class="card">' +
      '<div class="card-hd">' +
        '<div><div class="card-title"><span class="ico">🎧</span>音频清单</div>' +
        '<div class="card-sub">动画原声 / 桥梁书 / 章节书 —— 按等级从低到高排好了</div></div>' +
        '<span class="badge">' + list.length + ' / ' + DATA.audios.length + ' 项</span>' +
      '</div>' +
      '<div class="tabbar" style="margin-bottom:16px">' + lvChipsHtml(cur, "audioLv", esc) + '</div>' +
      '<div class="stack" style="gap:10px">' + cards + '</div>' +
      '<div class="note" style="margin-top:14px"><span class="ni">🔍</span><div>' +
        '找音频的通用办法：在 B 站或喜马拉雅搜「<b>动画名 + 英文 + 音频</b>」，比如「小猪佩奇 英文 音频」。' +
        'B 站的「音频合集」通常比视频更好用，可以直接用手机锁屏听。' +
      '</div></div>' +
    '</div>' +
  '</div>';
}

/* ---------------- 电子资源：渠道与状态 ---------------- */
function ebookChannelsFor(id) {
  var out = [];
  DATA.ebookChannels.forEach(function (c) {
    if (!c.covers || c.covers.indexOf(id) >= 0) out.push(c);
  });
  return out;
}

/* online = 确定有免费在线全文；search = 可在线检索；media = 只有音视频 */
function ebookStatus(id) {
  var ch = ebookChannelsFor(id);
  if (ch.some(function (c) { return c.access === "online"; })) return "online";
  if (ch.some(function (c) { return c.access === "borrow" || c.access === "sub"; })) return "search";
  return "media";
}

function ebookUrl(c, item) {
  var q = encodeURIComponent(item.en || item.cn || "");
  return c.url.indexOf("{q}") >= 0 ? c.url.replace("{q}", q) : c.url;
}

function ebookMine(S, id) {
  return (S.ebookLinks && S.ebookLinks[id]) || "";
}

function ebookFirstLv(lv) { return String(lv).split("-")[0]; }

/* ---------------- 电子资源 ---------------- */
function ebookTab(S, esc) {
  var online = [], search = [];
  DATA.parallel.forEach(function (it) {
    (ebookStatus(it.id) === "online" ? online : search).push(it);
  });
  var byRaz = function (a, b) {
    return Logic.razIndex(ebookFirstLv(a.lv)) - Logic.razIndex(ebookFirstLv(b.lv));
  };
  online.sort(byRaz);
  search.sort(byRaz);

  /* 渠道卡 */
  var chCards = DATA.ebookChannels.map(function (c) {
    return '<div class="res">' +
      '<div class="res-ico">' + (c.access === "online" ? "📖" : c.access === "borrow" ? "🔖" : c.access === "sub" ? "💳" : c.access === "audio" ? "🎧" : "🎬") + '</div>' +
      '<div class="res-body">' +
        '<div class="res-name">' + esc(c.name) +
          (c.vpn ? ' <span class="badge badge-warn">需外网</span>' : ' <span class="badge badge-ok">国内可访问</span>') +
        '</div>' +
        '<div class="res-meta">' + esc(c.price) + '</div>' +
        '<div class="res-note">' + esc(c.note) + '</div>' +
        '<div class="res-links">' +
          '<a class="btn btn-sm btn-primary" href="' + esc(c.url.indexOf("{q}") >= 0 ? c.url.replace("{q}", "") : c.url) + '" target="_blank" rel="noopener noreferrer">打开 ' + esc(c.short) + ' ↗</a>' +
        '</div>' +
      '</div>' +
    '</div>';
  }).join("");

  /* 单本行 */
  function row(it) {
    var mine = ebookMine(S, it.id);
    var st = ebookStatus(it.id);
    var chs = ebookChannelsFor(it.id);
    return '<div class="res" style="margin-bottom:9px">' +
      '<div class="res-ico" style="font-size:10.5px;font-weight:780;line-height:1.2;flex-direction:column;gap:1px">' +
        '<span>RAZ</span><span>' + esc(it.lv) + '</span>' +
      '</div>' +
      '<div class="res-body">' +
        '<div class="res-name">' + esc(it.cn) +
          ' <span style="font-size:11.5px;color:var(--muted);font-weight:500">' + esc(it.en) + '</span>' +
          (st === "online" ? ' <span class="badge badge-ok">可免费在线阅读</span>' : '') +
          (mine ? ' <span class="badge badge-info">★ 我的电子版</span>' : '') +
        '</div>' +
        '<div class="res-meta">' + esc(it.type) + ' · 适合 ' + esc(it.lv) + ' 档</div>' +
        '<div class="res-links">' +
          chs.map(function (c) {
            return '<a class="btn btn-sm ' + (c.access === "online" ? "btn-green" : "") + '" href="' +
              esc(ebookUrl(c, it)) + '" target="_blank" rel="noopener noreferrer">' +
              (c.access === "online" ? "📖 " : "🔍 ") + esc(c.short) +
              (c.vpn ? "（外网）" : "") + '</a>';
          }).join("") +
          (mine
            ? '<a class="btn btn-sm btn-primary" href="' + esc(mine) + '" target="_blank" rel="noopener noreferrer">▶ 打开我的电子版</a>' +
              '<button class="icon-btn" data-act="setEbookLink" data-id="' + it.id + '" title="修改我的链接">✎</button>'
            : '<button class="btn btn-sm" data-act="setEbookLink" data-id="' + it.id + '">＋ 我的链接</button>') +
        '</div>' +
      '</div>' +
    '</div>';
  }

  return '<div class="stack">' +
    '<div class="card" style="background:linear-gradient(160deg,#fff8f2,#fdeee4);border-color:#f6dfd0">' +
      '<div class="card-hd"><div><div class="card-title"><span class="ico">📖</span>图书电子资源</div>' +
      '<div class="card-sub">对着「经典书单」的 ' + DATA.parallel.length + ' 套书，逐本给检索入口</div></div></div>' +
      '<div style="font-size:13px;color:var(--ink-2);line-height:1.8">' +
        '<b>' + online.length + ' 套</b>我有<strong>确定的免费在线全文</strong>（牛津树、女巫温妮在 Oxford Owl；公有领域经典在 Gutenberg），这些在「经典书单」里会打上 <span class="badge badge-ok">📖 在线可读</span>。' +
        '<br>其余 <b>' + search.length + ' 套</b>没有稳定的免费电子版，我给的是<b>逐本检索入口</b>——能不能借到/读到，以站内结果为准，我不替你打包票。' +
        '<br><br><b>关于「导入到网站」：</b>这些书绝大多数仍在版权期内，不能把 PDF 打包进网页分发。' +
        '但你可以在下面任何一本书上点「＋ 我的链接」，把你自己的网盘分享页或在线文档存进来，点一下就能打开。' +
      '</div>' +
    '</div>' +

    '<div class="card">' +
      '<div class="card-hd"><div><div class="card-title"><span class="ico">🔗</span>去哪找</div>' +
      '<div class="card-sub">前两个是我核实过、确实能免费在线阅读的</div></div>' +
      '<span class="badge">' + DATA.ebookChannels.length + ' 个渠道</span></div>' +
      '<div class="stack" style="gap:10px">' + chCards + '</div>' +
    '</div>' +

    '<div class="card">' +
      '<div class="card-hd"><div><div class="card-title"><span class="ico">🟢</span>有免费在线全文（' + online.length + ' 套）</div>' +
      '<div class="card-sub">点绿色按钮直接读，牛津树请用 Levels 筛选对应 Stage</div></div></div>' +
      online.map(row).join("") +
    '</div>' +

    '<div class="card">' +
      '<div class="card-hd"><div><div class="card-title"><span class="ico">🔍</span>需要在线检索（' + search.length + ' 套）</div>' +
      '<div class="card-sub">B 站跟读视频最稳，其次是喜马拉雅音频；外网渠道能不能用取决于你的网络</div></div></div>' +
      search.map(row).join("") +
    '</div>' +
  '</div>';
}

/* ---------------- 免费资源站 ---------------- */
function sitesTab(esc) {
  var cards = DATA.sites.map(function (s) {
    return '<div class="res">' +
      '<div class="res-ico">' + esc(s.ico || "🔗") + '</div>' +
      '<div class="res-body">' +
        '<div class="res-name">' + esc(s.name) + '</div>' +
        '<div class="res-meta">' + esc(s.price) + ' · 适合 ' + esc(s.level) + '</div>' +
        '<div class="res-note">' + esc(s.note) + '</div>' +
        '<div class="res-links">' +
          '<a class="btn btn-sm btn-primary" href="' + esc(s.url) + '" target="_blank" rel="noopener noreferrer">打开网站 ↗</a>' +
        '</div>' +
      '</div>' +
    '</div>';
  }).join("");

  return '<div class="card">' +
      '<div class="card-hd"><div><div class="card-title"><span class="ico">🌐</span>免费 / 低成本资源站</div>' +
      '<div class="card-sub">' + DATA.sites.length + ' 个站点，按"最适合的级别"标注好了</div></div></div>' +
      '<div class="grid g2">' + cards + '</div>' +
      '<div class="note n-info" style="margin-top:14px"><span class="ni">🌍</span><div>' +
        '外网站点（Oxford Owl、Storyline Online）有时会慢或打不开，<b>Unite for Literacy、StoryWeaver、Monkey Pen 一般没问题</b>。' +
        '打不开就换，不用纠结——你手上有纸质 RAZ，那才是主力。' +
      '</div></div>' +
    '</div>';
}

/* ---------------- 高频词 ---------------- */
function sightTab(S, esc) {
  var ss = Logic.sightStats(S);
  var groups = [
    { key: "prePrimer", d: DATA.sight.prePrimer },
    { key: "primer", d: DATA.sight.primer }
  ];

  var body = groups.map(function (g) {
    var known = g.d.words.filter(function (w) { return S.sight && S.sight[w]; }).length;
    var pct = Math.round(known * 100 / g.d.words.length);
    return '<div class="card">' +
      '<div class="card-hd">' +
        '<div><div class="card-title">' + esc(g.d.name) + '</div>' +
        '<div class="card-sub">' + esc(g.d.note) + '</div></div>' +
        '<span class="badge ' + (pct === 100 ? "badge-ok" : "badge-warn") + '">' + known + ' / ' + g.d.words.length + '</span>' +
      '</div>' +
      '<div class="bar ' + (pct === 100 ? "green" : "") + '" style="margin-bottom:14px"><i style="width:' + pct + '%"></i></div>' +
      '<div class="words">' +
        g.d.words.map(function (w) {
          var on = S.sight && S.sight[w];
          return '<span class="wchip ' + (on ? "is-known" : "") + '">' +
            '<button class="wchip-main" data-act="sayWord" data-word="' + esc(w) + '">' + esc(w) + '</button>' +
            '<button class="wchip-tick" data-act="toggleWord" data-word="' + esc(w) + '" data-bucket="sight" title="标记已掌握">✓</button>' +
          '</span>';
        }).join("") +
      '</div>' +
    '</div>';
  }).join("");

  return '<div class="stack">' +
    '<div class="card" style="background:linear-gradient(160deg,#fff8f2,#fdeee4);border-color:#f6dfd0">' +
      '<div class="row" style="gap:16px">' +
        '<div style="flex:1;min-width:0">' +
          '<div class="card-title" style="margin-bottom:6px"><span class="ico">👀</span>高频词（Sight Words）</div>' +
          '<div style="font-size:13px;color:var(--ink-2);line-height:1.7">' +
            '高频词不用拼、不用背，要的是<b>「一眼认出」</b>——看到就读出来，不经过大脑分析。' +
            '这 92 个词占了低级别读物里约一半的单词量，认熟了 RAZ 到 D 级会明显轻松。' +
            '<br><br>👉 点单词听发音；点右边的 <b>✓</b> 标记已掌握。' +
          '</div>' +
        '</div>' +
        '<div style="text-align:center;flex:none">' +
          '<div style="font-size:30px;font-weight:780;color:var(--brand-dark)">' + ss.pct + '%</div>' +
          '<div style="font-size:11.5px;color:var(--muted)">' + ss.known + ' / ' + ss.total + ' 已认</div>' +
        '</div>' +
      '</div>' +
    '</div>' +
    body +
  '</div>';
}

/* ---------------- 家长锦囊 ---------------- */
function tipsTab(esc) {
  return '<div class="card">' +
      '<div class="card-hd"><div><div class="card-title"><span class="ico">💡</span>10 条最该先知道的事</div>' +
      '<div class="card-sub">比买什么书、上什么课都重要</div></div></div>' +
      '<div class="stack" style="gap:10px">' +
        DATA.tips.map(function (t, i) {
          return '<div style="display:flex;gap:12px;padding:13px 15px;border-radius:14px;background:#fffaf4;border:1px solid #f6e6d6">' +
            '<div style="width:26px;height:26px;flex:none;border-radius:9px;background:var(--brand);color:#fff;display:grid;place-items:center;font-size:12.5px;font-weight:780">' + (i + 1) + '</div>' +
            '<div style="min-width:0">' +
              '<div style="font-size:14px;font-weight:680;margin-bottom:3px">' + esc(t.t) + '</div>' +
              '<div style="font-size:12.8px;color:var(--ink-2);line-height:1.72">' + esc(t.d) + '</div>' +
            '</div>' +
          '</div>';
        }).join("") +
      '</div>' +
    '</div>';
}

/* ---------------- 动作 ---------------- */
ELS.act("mapTab", function (el) {
  ELS.ui.mapTab = el.getAttribute("data-tab");
  ELS.render();
});

ELS.act("pickLevel", function (el) {
  ELS.ui.selLevel = el.getAttribute("data-level");
  ELS.render();
});

ELS.act("setLevel", function (el) {
  var S = ELS.state;
  var kind = el.getAttribute("data-kind");
  var lv = el.getAttribute("data-level");
  S.settings[kind] = lv;
  ELS.commit();
  ELS.toast((kind === "level" ? "当前级别已设为 " : "目标级别已设为 ") + Logic.levelLabel(lv));
});

ELS.act("videoLv", function (el) {
  ELS.ui.videoLv = el.getAttribute("data-lv");
  ELS.render();
});

ELS.act("audioLv", function (el) {
  ELS.ui.audioLv = el.getAttribute("data-lv");
  ELS.render();
});
