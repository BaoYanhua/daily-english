/* ============================================================================
 * 视图：我的资料库（百度网盘等本地资料清单）
 * ==========================================================================*/

function vaultKindMeta(id) {
  var ks = DATA.resourceRules.kinds;
  for (var i = 0; i < ks.length; i++) if (ks[i].id === id) return ks[i];
  return ks[ks.length - 1];
}

function vaultCatMeta(id) {
  var cs = DATA.resourceRules.categories;
  for (var i = 0; i < cs.length; i++) if (cs[i].id === id) return cs[i];
  return cs[cs.length - 1];
}

function vaultImport(items, merge) {
  var S = ELS.state;
  var base = merge ? (S.vault.items || []).slice() : [];
  var seen = {};
  base.forEach(function (r) { seen[String(r.path).toLowerCase()] = 1; });
  var added = 0;
  items.forEach(function (r) {
    var k = String(r.path).toLowerCase();
    if (seen[k]) return;
    seen[k] = 1;
    base.push(r);
    added++;
  });
  S.vault = { items: base.slice(0, 8000), updatedAt: Logic.todayKey() };
  ELS.save();
  return { added: added, total: S.vault.items.length, skipped: items.length - added };
}

ELS.register("vault", function () {
  var S = ELS.state;
  var esc = ELS.esc;
  var items = Logic.vaultItems(S);
  var sm = Logic.vaultSummary(S);
  var filterCat = ELS.ui.vaultCat || "all";
  var q = String(ELS.ui.vaultQuery || "").toLowerCase().trim();

  /* ---------- 空状态 ---------- */
  if (!items.length) {
    return '<div class="stack">' +
      '<div class="card" style="background:linear-gradient(160deg,#fff8f2,#fdeee4);border-color:#f6dfd0">' +
        '<div class="card-hd"><div><div class="card-title"><span class="ico">🗃️</span>我的资料库</div>' +
        '<div class="card-sub">把网盘里的资料清单导进来，网站帮你分类、配级别、找出缺口</div></div></div>' +
        '<div style="font-size:13px;color:var(--ink-2);line-height:1.9">' +
          '资料还在百度网盘里没关系——网站<b>不需要</b>连你的网盘，只要一份文件清单就能工作。' +
          '拿到清单只需要两步：' +
        '</div>' +
        '<div class="grid g2" style="margin-top:14px">' +
          '<div style="background:rgba(255,255,255,.8);border-radius:14px;padding:14px 16px">' +
            '<div style="font-weight:700;font-size:14px;margin-bottom:6px">① 生成清单</div>' +
            '<div style="font-size:12.5px;color:var(--ink-2);line-height:1.8">' +
              '如果你电脑上装了百度网盘客户端，把资料<b>下载或同步</b>到一个文件夹里；<br>' +
              '把 <b>导出资料清单.bat</b> 复制到那个文件夹，双击运行 → 生成 <b>filelist.txt</b>。' +
            '</div>' +
          '</div>' +
          '<div style="background:rgba(255,255,255,.8);border-radius:14px;padding:14px 16px">' +
            '<div style="font-weight:700;font-size:14px;margin-bottom:6px">② 拖进来</div>' +
            '<div style="font-size:12.5px;color:var(--ink-2);line-height:1.8">' +
              '点下面的「导入资料清单」，把 filelist.txt 拖进去，或者直接粘贴路径。' +
              '没有客户端也没关系——截图或复制文件名列表，粘进来同样能识别。' +
            '</div>' +
          '</div>' +
        '</div>' +
        '<div class="row" style="margin-top:16px">' +
          '<button class="btn btn-primary btn-lg" data-act="openVaultImport">📥 导入资料清单</button>' +
        '</div>' +
      '</div>' +
      '<div class="card">' +
        '<div class="card-title" style="margin-bottom:10px"><span class="ico">🧠</span>导进来之后会得到什么</div>' +
        '<div class="stack" style="gap:9px">' +
          ['自动按系列分类（RAZ / 牛津树 / 海尼曼 / 小猪佩奇 …）',
           '自动识别类型（视频 / 音频 / 电子书 / 点读包）',
           '自动抓出 RAZ 级别、牛津树 Stage',
           '和「经典书单」73 套、动画 22 部、音频 21 项做匹配，告诉你缺什么',
           '按级别提醒：哪些 RAZ 级别你有、哪些没有'
          ].map(function (t, i) {
            return '<div class="statline"><span class="badge badge-ok">' + (i + 1) + '</span>' +
              '<span class="lb" style="min-width:0;flex:1">' + esc(t) + '</span></div>';
          }).join("") +
        '</div>' +
      '</div>' +
    '</div>';
  }

  /* ---------- 有数据 ---------- */
  var an = Logic.vaultAnalysis(S);

  var kpi = '<div class="grid g4">' +
    '<div class="kpi"><div class="kpi-label">资料总数</div>' +
      '<div class="kpi-num">' + sm.total + '<small>个文件</small></div>' +
      '<div class="kpi-foot">更新于 ' + (sm.updatedAt ? Logic.fmtMD(sm.updatedAt) : "—") + '</div></div>' +
    '<div class="kpi k-green"><div class="kpi-label">视频</div>' +
      '<div class="kpi-num">' + (sm.byKind.video || 0) + '<small>个</small></div>' +
      '<div class="kpi-foot">可用于「动画清单」对应级别</div></div>' +
    '<div class="kpi k-gold"><div class="kpi-label">音频</div>' +
      '<div class="kpi-num">' + (sm.byKind.audio || 0) + '<small>个</small></div>' +
      '<div class="kpi-foot">裸听的主力材料</div></div>' +
    '<div class="kpi k-blue"><div class="kpi-label">电子书</div>' +
      '<div class="kpi-num">' + (sm.byKind.ebook || 0) + '<small>个</small></div>' +
      '<div class="kpi-foot">PDF / epub 等</div></div>' +
  '</div>';

  /* 覆盖率 */
  var catRate = Math.round(an.catalog.hit.length * 100 / DATA.parallel.length);
  var razBoxes = an.razCodes.map(function (c) {
    var n = an.razHave[c.toLowerCase()] || 0;
    return '<span style="display:inline-flex;flex-direction:column;align-items:center;justify-content:center;' +
      'width:38px;height:34px;border-radius:9px;font-size:10.5px;font-weight:700;' +
      (n ? 'background:var(--green-soft);border:1px solid #cbe8dc;color:#1f7a5f' : 'background:#fff;border:1px dashed var(--line);color:var(--muted)') + '">' +
      esc(c.toUpperCase()) + (n ? '<span style="font-size:9px;font-weight:600;opacity:.85">' + n + '</span>' : '') +
    '</span>';
  }).join(" ");

  var hitNames = an.catalog.hit.slice(0, 14).map(function (it) {
    return '<span class="badge badge-ok">' + esc(it.cn) + '</span>';
  }).join(" ");
  var missNames = an.catalog.miss.slice(0, 10).map(function (it) {
    return '<span class="badge">' + esc(it.cn) + '</span>';
  }).join(" ");

  /* 应用建议 */
  var advice = [];
  if (an.catalog.hit.length) {
    advice.push('把命中的这 ' + an.catalog.hit.length + ' 套点「加入书架」，就能开始记阅读遍数了。');
  }
  if ((sm.byKind.audio || 0) > (sm.byKind.video || 0) * 2) {
    advice.push('你音频明显多于视频——音频适合裸听，但缺少画面支撑，建议补几部对应级别的动画。');
  }
  if ((sm.byKind.video || 0) > (sm.byKind.audio || 0) * 2) {
    advice.push('视频多、音频少。建议把看过的动画转成音频循环听，这才是听力的主战场（见「音频清单」）。');
  }
  if (an.razCovered > 0) {
    advice.push('RAZ 覆盖了 ' + an.razCovered + ' / 29 个级别' + (an.razCovered < 6 ? '，偏低年级够用，但要留意往上补。' : '，跨度不错。'));
  } else {
    advice.push('没识别出 RAZ 级别的文件——如果文件名里有「RAZ-aa」这类字样，重新导入时会被自动抓出来。');
  }
  if (an.catalog.miss.length) {
    advice.push('书单里还有 ' + an.catalog.miss.length + ' 套没在资料里找到，可以对照「经典书单」的「还没买」一起看。');
  }

  var analysisCard =
    '<div class="card">' +
      '<div class="card-hd"><div><div class="card-title"><span class="ico">🧠</span>这些资料怎么用起来</div>' +
      '<div class="card-sub">和网站已有的书单 / 动画 / 音频做交叉分析</div></div></div>' +

      '<div class="grid g3">' +
        '<div style="background:var(--bg-soft);border-radius:14px;padding:13px 15px">' +
          '<div style="font-size:11.5px;color:var(--muted);font-weight:650">经典书单匹配</div>' +
          '<div style="font-size:22px;font-weight:780;margin:2px 0 4px">' + an.catalog.hit.length + '<small style="font-size:12px;color:var(--muted)"> / ' + DATA.parallel.length + '</small></div>' +
          '<div class="bar green"><i style="width:' + catRate + '%"></i></div>' +
        '</div>' +
        '<div style="background:var(--bg-soft);border-radius:14px;padding:13px 15px">' +
          '<div style="font-size:11.5px;color:var(--muted);font-weight:650">动画清单匹配</div>' +
          '<div style="font-size:22px;font-weight:780;margin:2px 0 4px">' + an.videos.hit.length + '<small style="font-size:12px;color:var(--muted)"> / ' + DATA.videos.length + '</small></div>' +
          '<div class="bar gold"><i style="width:' + Math.round(an.videos.hit.length * 100 / DATA.videos.length) + '%"></i></div>' +
        '</div>' +
        '<div style="background:var(--bg-soft);border-radius:14px;padding:13px 15px">' +
          '<div style="font-size:11.5px;color:var(--muted);font-weight:650">音频清单匹配</div>' +
          '<div style="font-size:22px;font-weight:780;margin:2px 0 4px">' + an.audios.hit.length + '<small style="font-size:12px;color:var(--muted)"> / ' + DATA.audios.length + '</small></div>' +
          '<div class="bar"><i style="width:' + Math.round(an.audios.hit.length * 100 / DATA.audios.length) + '%"></i></div>' +
        '</div>' +
      '</div>' +

      '<div style="margin-top:16px">' +
        '<div style="font-size:12.5px;font-weight:680;margin-bottom:8px">RAZ 级别覆盖（数字=该级文件数）</div>' +
        '<div style="display:flex;flex-wrap:wrap;gap:5px">' + razBoxes + '</div>' +
      '</div>' +

      (an.catalog.hit.length ? '<div style="margin-top:16px"><div style="font-size:12.5px;font-weight:680;margin-bottom:6px">资料里已有的书单系列</div><div style="display:flex;flex-wrap:wrap;gap:5px">' + hitNames + '</div></div>' : '') +
      (an.catalog.miss.length ? '<div style="margin-top:12px"><div style="font-size:12.5px;font-weight:680;margin-bottom:6px">还没有资料的（前 10）</div><div style="display:flex;flex-wrap:wrap;gap:5px">' + missNames + '</div></div>' : '') +

      '<div class="note n-brand" style="margin-top:16px"><span class="ni">💡</span><div>' +
        advice.map(function (a) { return "· " + esc(a); }).join("<br>") +
      '</div></div>' +
    '</div>';

  /* 分类筛选 */
  var cats = Object.keys(sm.byCat).sort(function (a, b) {
    return sm.byCat[b] - sm.byCat[a];
  });
  var chips = '<button class="tab ' + (filterCat === "all" ? "is-on" : "") + '" data-act="vaultCat" data-cat="all">全部 ' +
      '<span style="opacity:.6">' + sm.total + '</span></button>' +
    cats.map(function (c) {
      var m = vaultCatMeta(c);
      return '<button class="tab ' + (filterCat === c ? "is-on" : "") + '" data-act="vaultCat" data-cat="' + c + '">' +
        esc(m.label) + ' <span style="opacity:.6">' + sm.byCat[c] + '</span></button>';
    }).join("");

  /* 列表 */
  var list = items.filter(function (r) {
    if (filterCat !== "all" && r.cat !== filterCat) return false;
    if (q && String(r.path).toLowerCase().indexOf(q) < 0) return false;
    return true;
  });
  var LIMIT = 300;
  var shown = list.slice(0, LIMIT);

  var rows = shown.map(function (r) {
    var k = vaultKindMeta(r.kind);
    var c = vaultCatMeta(r.cat);
    return '<div class="res" style="margin-bottom:7px">' +
      '<div class="res-ico" style="font-size:16px">' + k.ico + '</div>' +
      '<div class="res-body">' +
        '<div class="res-name" style="font-size:13.5px;font-weight:600">' + esc(r.name) +
          ' <span style="font-size:10.5px;color:var(--muted);text-transform:uppercase">.' + esc(r.ext) + '</span></div>' +
        '<div class="res-meta">' + esc(c.ico) + ' ' + esc(c.label) + ' · ' + esc(k.label) +
          (r.level ? ' · <b style="color:var(--brand-dark)">' + esc(r.level) + '</b>' : '') + '</div>' +
      '</div>' +
    '</div>';
  }).join("");

  return '<div class="stack">' + kpi + analysisCard +
    '<div class="card">' +
      '<div class="card-hd">' +
        '<div><div class="card-title"><span class="ico">🗃️</span>资料明细</div>' +
        '<div class="card-sub">共 ' + list.length + ' 个文件' + (list.length > LIMIT ? '，只显示前 ' + LIMIT + ' 个（用搜索或分类缩小范围）' : '') + '</div></div>' +
        '<div class="row">' +
          '<input class="inp" id="vaultSearch" placeholder="搜文件名…" value="' + esc(ELS.ui.vaultQuery || "") + '" style="width:160px">' +
          '<button class="btn btn-sm btn-primary" data-act="openVaultImport">📥 重新导入</button>' +
        '</div>' +
      '</div>' +
      '<div class="tabbar" style="margin-bottom:14px">' + chips + '</div>' +
      '<div class="stack" style="gap:0">' + rows + '</div>' +
    '</div>' +

    '<div class="card" style="text-align:center">' +
      '<div style="font-size:12px;color:var(--muted);line-height:1.8">' +
        '资料清单只记录文件名，<b>不会上传任何文件</b>，也不连接你的网盘<br>' +
        '<button class="link-btn" data-act="vaultClear">清空资料库</button>' +
      '</div>' +
    '</div>' +
  '</div>';
}, function (root) {
  var inp = root.querySelector("#vaultSearch");
  if (!inp) return;
  var timer = null;
  inp.addEventListener("input", function () {
    ELS.ui.vaultQuery = inp.value;
    clearTimeout(timer);
    timer = setTimeout(function () {
      ELS.render();
      var again = document.querySelector("#vaultSearch");
      if (again) { again.focus(); try { again.setSelectionRange(again.value.length, again.value.length); } catch (e) { } }
    }, 280);
  });
});

/* ---------------- 动作 ---------------- */

ELS.act("vaultCat", function (el) {
  ELS.ui.vaultCat = el.getAttribute("data-cat");
  ELS.render();
});

ELS.act("vaultClear", function () {
  var S = ELS.state;
  if (!window.confirm("清空资料库清单？\n\n只会删掉网站里的文件名索引，你网盘里的文件不受影响。")) return;
  S.vault = { items: [], updatedAt: "" };
  ELS.commit();
  ELS.toast("资料库已清空");
});

ELS.act("openVaultImport", function () {
  ELS.openModal(
    '<div class="modal-hd"><div><div class="modal-title">📥 导入资料清单</div>' +
    '<div class="modal-sub">支持 filelist.txt，也支持直接粘贴路径或文件名</div></div>' +
    '<button class="icon-btn" data-act="closeModal">✕</button></div>' +

    '<div class="stack">' +
      '<div class="field"><label>方式一：选择 filelist.txt</label>' +
        '<input type="file" id="vfFile" accept=".txt,.csv,.log,text/plain" class="inp" style="padding:7px">' +
        '<div class="hint">把「导出资料清单.bat」生成的 filelist.txt 选进来即可。</div></div>' +

      '<div class="field"><label>方式二：直接粘贴</label>' +
        '<textarea class="txa" id="vfText" placeholder="一行一条，例如：&#10;D:\\英语资料\\RAZ\\RAZ-aa\\At the Park.pdf&#10;D:\\英语资料\\小猪佩奇 英文版\\S1-01.mp4&#10;牛津树L6-05 The Laughing Princess.mp3"></textarea></div>' +

      '<label class="switch"><input type="checkbox" id="vfMerge" checked> 合并到现有资料（不勾选则覆盖）</label>' +

      '<div id="vfPreview"></div>' +

      '<div class="row" style="justify-content:flex-end">' +
        '<button class="btn" data-act="closeModal">取消</button>' +
        '<button class="btn" id="vfParse">解析预览</button>' +
        '<button class="btn btn-primary" id="vfGo" disabled>确认导入</button>' +
      '</div>' +
    '</div>',

    {
      mount: function (root) {
        var ta = root.querySelector("#vfText");
        var file = root.querySelector("#vfFile");
        var prev = root.querySelector("#vfPreview");
        var go = root.querySelector("#vfGo");
        var parsed = [];

        function renderPreview() {
          if (!parsed.length) {
            prev.innerHTML = '<div class="empty" style="padding:16px">没有解析到内容，检查一下粘贴的是不是空的</div>';
            go.disabled = true;
            return;
          }
          var byCat = {}, byKind = {};
          parsed.forEach(function (r) {
            byCat[r.cat] = (byCat[r.cat] || 0) + 1;
            byKind[r.kind] = (byKind[r.kind] || 0) + 1;
          });
          var catTags = Object.keys(byCat).sort(function (a, b) { return byCat[b] - byCat[a]; })
            .map(function (c) { return '<span class="badge badge-ok">' + vaultCatMeta(c).label + ' ' + byCat[c] + '</span>'; }).join(" ");
          var kindTags = Object.keys(byKind).sort(function (a, b) { return byKind[b] - byKind[a]; })
            .map(function (k) { return '<span class="badge">' + vaultKindMeta(k).label + ' ' + byKind[k] + '</span>'; }).join(" ");
          var sample = parsed.slice(0, 6).map(function (r) {
            return '<div style="font-size:11.5px;color:var(--ink-2);line-height:1.7;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">' +
              '· ' + ELS.esc(r.name) + ' <span style="color:var(--muted)">[' + vaultCatMeta(r.cat).label + ' / ' + vaultKindMeta(r.kind).label + (r.level ? ' / ' + r.level : '') + ']</span></div>';
          }).join("");

          prev.innerHTML =
            '<div class="note n-info"><span class="ni">📊</span><div>' +
              '解析到 <b>' + parsed.length + '</b> 个文件<br>' +
              '<div style="margin-top:6px;display:flex;flex-wrap:wrap;gap:5px">' + kindTags + '</div>' +
              '<div style="margin-top:5px;display:flex;flex-wrap:wrap;gap:5px">' + catTags + '</div>' +
              '<div style="margin-top:9px;padding-top:8px;border-top:1px dashed rgba(0,0,0,.1)">' + sample + '</div>' +
            '</div></div>';
          go.disabled = false;
        }

        root.querySelector("#vfParse").addEventListener("click", function () {
          parsed = Logic.parseResourceList(ta.value);
          renderPreview();
        });

        file.addEventListener("change", function () {
          var f = file.files && file.files[0];
          if (!f) return;
          var fr = new FileReader();
          fr.onload = function () {
            ta.value = fr.result;
            parsed = Logic.parseResourceList(ta.value);
            renderPreview();
          };
          fr.onerror = function () { ELS.toast("读取文件失败"); };
          fr.readAsText(f);
        });

        go.addEventListener("click", function () {
          if (!parsed.length) return;
          var merge = root.querySelector("#vfMerge").checked;
          var r = vaultImport(parsed, merge);
          ELS.closeModal();
          ELS.render();
          ELS.toast("导入 " + r.added + " 个" + (r.skipped ? "，跳过重复 " + r.skipped + " 个" : "") + "，现有 " + r.total + " 个");
        });
      }
    }
  );
});
