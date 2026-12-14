# -*- coding: utf-8 -*-
"""実験で配る楽譜を 1 つの HTML にまとめて、1 回の印刷で刷れるようにする。

print-score.html は 1 曲ずつファイルを選ぶ作りで、枚数のぶんエクスプローラーを
開くことになる。こちらは**楽譜を HTML に埋め込んである**ので、
ダブルクリックで開いて Ctrl+P を 1 回押すだけで全部出る。

【2026-12-14 に 6 枚 → 2 枚】指導教員との相談で精度調査が差し替わり、
「わざと違う指(ng)」の紙が要らなくなった(調査 1 がすべての指を試すため)。

【なぜ埋め込むのか】
file:// で開いたページは fetch でファイルを読めない(ブラウザが止める)。
開発サーバを立てれば読めるが、印刷のために毎回サーバを起動するのは本末転倒。

【埋め込みが古くならないようにする】
楽譜を作り直したら、このスクリプトも実行し直すこと。忘れると
**紙の運指とアプリの運指が食い違う**。それを防ぐため、埋め込んだ中身が
gakufu/ の元ファイルと一致しているかを tests/songs/printSheet.test.ts が確かめている。

【拡大率の既定は 1.6】参加者はこの紙の指番号を見ながら弾くので、小さいと読めない。
1.0 だと A4 の上 3 分の 1 しか使わず、音符も指番号も小さすぎた。
白紙のページが混ざるときだけ下げる。

使い方:  python tools/gen-print-sheet.py
"""
import io
import os

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

# 印刷する順番。実験で弾いてもらう順と同じにする
#
# B 和音は予備なので刷らない(時間に余裕があるときだけ使う。
# 必要になったら ("gakufu/acc-b-chord.musicxml", "予備") を足して刷り直す)
SHEETS = [
    ("gakufu/acc-fingers.musicxml", "調査 1"),
    ("gakufu/acc-scale.musicxml", "調査 2"),
]

OUT = os.path.join(ROOT, "tools", "print-sheet.html")

blocks = []
for i, (path, kind) in enumerate(SHEETS):
    xml = io.open(os.path.join(ROOT, path), encoding="utf-8").read()
    # <script type="text/plain"> の中に入れるので、終了タグだけ壊しておく
    # (MusicXML には出てこないが、念のため)
    xml = xml.replace("</script", "<\\/script")
    blocks.append(
        '<script type="text/plain" class="xml" data-src="%s" data-kind="%s">\n%s\n</script>'
        % (path, kind, xml)
    )

html = """<!DOCTYPE html>
<!--
  このファイルは自動生成です。直接編集しないこと。
  作り直す:  python tools/gen-print-sheet.py
-->
<html lang="ja">
<head>
<meta charset="UTF-8" />
<title>実験で配る楽譜 2 枚</title>
<script src="../node_modules/opensheetmusicdisplay/build/opensheetmusicdisplay.min.js"></script>
<style>
  body { margin: 0; background: #f4f4f4; font-family: "Meiryo", sans-serif; }
  #bar { position: sticky; top: 0; background: #fff; border-bottom: 1px solid #ccc;
         padding: 10px 16px; display: flex; gap: 14px; align-items: center; flex-wrap: wrap; }
  #bar b { font-size: 15px; }
  #status { color: #c60; }
  .page { width: 1000px; margin: 16px auto; background: #fff; padding: 10px 0;
          box-shadow: 0 1px 4px rgba(0,0,0,.2); }
  .page + .page { page-break-before: always; }
  .kind { width: 1000px; margin: 0 auto; font-size: 13px; color: #555; padding: 0 0 2px 8px; }
  @media print {
    body { background: #fff; }
    #bar { display: none; }
    .page { margin: 0; box-shadow: none; padding: 0; }
  }
</style>
</head>
<body>
<div id="bar">
  <b>実験で配る楽譜 2 枚</b>
  <label>拡大率: <input type="number" id="zoom" value="1.6" step="0.1" min="0.4" max="2.0" style="width:60px"></label>
  <button id="print" disabled>この 2 枚を印刷する</button>
  <span id="status">読み込み中…</span>
  <span style="font-size:13px;color:#555">
    印刷設定は <b>A4・縦・余白なし(または最小)</b>。
    白紙のページが混ざるときは拡大率を下げて、もう一度押してください。
  </span>
</div>
<div id="pages"></div>

__XML__

<script>
(function () {
  var zoomInput = document.getElementById("zoom");
  var statusEl = document.getElementById("status");
  var printBtn = document.getElementById("print");
  var pagesEl = document.getElementById("pages");
  var sources = [].slice.call(document.querySelectorAll("script.xml"));

  function render() {
    printBtn.disabled = true;
    pagesEl.innerHTML = "";
    statusEl.textContent = "描画中…";
    var zoom = parseFloat(zoomInput.value) || 1.0;

    // 1 枚ずつ順番に描く(同時に描くと OSMD が取り違えることがある)
    var i = 0;
    function next() {
      if (i >= sources.length) {
        statusEl.textContent = sources.length + " 枚できました。印刷してください";
        printBtn.disabled = false;
        return;
      }
      var src = sources[i];
      var label = document.createElement("div");
      label.className = "kind";
      label.textContent = (i + 1) + " / " + sources.length + "  " + src.dataset.kind;
      var div = document.createElement("div");
      div.className = "page";
      pagesEl.appendChild(label);
      pagesEl.appendChild(div);

      var osmd = new opensheetmusicdisplay.OpenSheetMusicDisplay(div, {
        autoResize: false,
        drawTitle: true,
        drawPartNames: false,
        drawFingerings: true,
        fingeringPosition: "above",
        pageFormat: "A4_P"
      });
      osmd.load(src.textContent).then(function () {
        osmd.zoom = zoom;   // ★ load() の後。load() の内部 reset() で 1 に戻るため
        osmd.render();
        i++;
        setTimeout(next, 0);
      }).catch(function (e) {
        statusEl.textContent = "エラー: " + src.dataset.src + " / " + e.message;
      });
    }
    next();
  }

  printBtn.addEventListener("click", function () { window.print(); });
  zoomInput.addEventListener("change", render);
  render();
})();
</script>
</body>
</html>
"""
html = html.replace("__XML__", "\n".join(blocks))
io.open(OUT, "w", encoding="utf-8", newline="\n").write(html)
print("書き出しました: tools/print-sheet.html(%d 枚)" % len(SHEETS))
