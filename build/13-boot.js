/* ============================================================================
 * BOOT —— 所有视图注册完成后启动
 * ==========================================================================*/
(function () {
  function boot() {
    try {
      ELS.start();
    } catch (e) {
      console.error(e);
      var views = document.getElementById("views");
      if (views) {
        views.innerHTML =
          '<div class="card" style="border-color:#f2cfc6;background:#fdf1ee">' +
          '<div class="card-title" style="color:#b4402c">启动时出错了</div>' +
          '<div style="font-size:13px;margin-top:8px;line-height:1.8">' +
          '错误信息：<code>' + (e && e.message ? e.message : String(e)) + '</code><br><br>' +
          '可以尝试：① 刷新页面；② 换用 Edge 或 Chrome 打开；③ 如果之前导入过备份文件，可能是数据格式不兼容，' +
          '可在浏览器控制台执行 <code>localStorage.removeItem("els_v1")</code> 后刷新（会清空数据）。' +
          '</div></div>';
      }
    }
  }
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot);
  } else {
    boot();
  }
})();
