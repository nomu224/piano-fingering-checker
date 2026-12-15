# -*- coding: utf-8 -*-
"""参加者に渡す書類(同意書・事前/事後アンケート)を、印刷できる 1 ページにまとめる。

docs/experiment-forms.md の **1〜3 章だけ**を読んで HTML にする。
4 章(実験者用の記録用紙)は Excel 版があるので入れない。

ダブルクリックで開いて Ctrl+P を押すだけ。A4 縦で 1 章につき 1 枚。

【正本は md のほう】
中身を直すときは docs/experiment-forms.md を直して、このスクリプトを実行し直す。
HTML を直接編集しないこと(次の実行で消える)。
忘れても気づけるよう、md のハッシュを HTML に埋め込み、
tests/docs/formsPrint.test.ts が一致を確かめている。

使い方:  python tools/gen-forms-print.py
"""
import hashlib
import html as html_mod
import io
import os
import re

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, "docs", "experiment-forms.md")
OUT = os.path.join(ROOT, "docs", "forms-print.html")

md = io.open(SRC, encoding="utf-8").read()
digest = hashlib.sha256(md.encode("utf-8")).hexdigest()[:16]

# ---- 1〜3 章だけ取り出す ----
# 「# 1. 」から「# 4. 」の直前まで。4 章は記録用紙(Excel 版がある)なので入れない
start = md.index("# 1. 実験参加の同意書")
end = md.index("# 4. 実験者用の記録用紙")
body = md[start:end]


def inline(t: str) -> str:
    """太字とコードだけ処理する(リンクは紙では意味が無いので文字だけ残す)"""
    t = html_mod.escape(t)
    t = re.sub(r"\[([^\]]+)\]\([^)]+\)", r"\1", t)
    t = re.sub(r"\*\*(.+?)\*\*", r"<b>\1</b>", t)
    t = re.sub(r"`([^`]+)`", r"<code>\1</code>", t)
    return t


def convert(text: str) -> str:
    out = []
    lines = text.split("\n")
    i = 0
    in_ul = False
    in_quote = False

    def close():
        nonlocal in_ul, in_quote
        if in_ul:
            out.append("</ul>")
            in_ul = False
        if in_quote:
            out.append("</div>")
            in_quote = False

    while i < len(lines):
        ln = lines[i]

        # 記入欄(``` で囲まれたところ)。行数ぶんの高さを取る
        if ln.strip().startswith("```"):
            close()
            i += 1
            inner = []
            while i < len(lines) and not lines[i].strip().startswith("```"):
                inner.append(lines[i])
                i += 1
            i += 1
            # 中身が空白だけなら記入欄、文字があれば（署名欄のように）そのまま出す
            if any(s.strip() for s in inner):
                out.append('<div class="fill">' +
                           "<br>".join(html_mod.escape(s) if s.strip() else "&nbsp;" for s in inner) +
                           "</div>")
            else:
                out.append('<div class="fill" style="height:%dmm"></div>' % max(10, len(inner) * 8))
            continue

        # 表
        if ln.startswith("|"):
            close()
            rows = []
            while i < len(lines) and lines[i].startswith("|"):
                rows.append(lines[i])
                i += 1
            cells = [[c.strip() for c in r.strip().strip("|").split("|")] for r in rows]
            cells = [c for c in cells if not all(set(x) <= set("-: ") for x in c)]
            out.append("<table>")
            for n, row in enumerate(cells):
                tag = "th" if n == 0 else "td"
                out.append("<tr>" + "".join(f"<{tag}>{inline(c)}</{tag}>" for c in row) + "</tr>")
            out.append("</table>")
            continue

        s = ln.strip()
        if s == "---":
            # 【ページ区切りにしない】md の --- は章の中にもある。そこで改ページすると
            # **同意書の署名欄だけが次のページに飛ぶ**。署名は本文と同じ紙に無いと困る。
            # 改ページは「# の章の切れ目」だけで入れる(下の h1 の分岐)
            close()
        elif s.startswith("# "):
            close()
            # 2 つ目以降の章は新しい紙から始める(1 枚目=同意書 / 2=事前 / 3=事後)
            if any(x.startswith("<h1>") for x in out):
                out.append('<div class="pagebreak"></div>')
            out.append(f"<h1>{inline(s[2:])}</h1>")
        elif s.startswith("## "):
            close()
            out.append(f"<h2>{inline(s[3:])}</h2>")
        elif s.startswith("### "):
            close()
            out.append(f"<h3>{inline(s[4:])}</h3>")
        elif s.startswith("> "):
            if in_ul:
                out.append("</ul>")
                in_ul = False
            if not in_quote:
                out.append('<div class="note">')
                in_quote = True
            t = s[2:].strip()
            out.append(f"<div>{inline(t[2:]) if t.startswith('- ') else inline(t)}</div>")
        elif s.startswith("- "):
            if in_quote:
                out.append("</div>")
                in_quote = False
            if not in_ul:
                out.append("<ul>")
                in_ul = True
            out.append(f"<li>{inline(s[2:])}</li>")
        elif s == "":
            close()
        else:
            close()
            out.append(f"<p>{inline(s)}</p>")
        i += 1
    close()
    return "\n".join(out)


html = """<!DOCTYPE html>
<!--
  このファイルは自動生成です。直接編集しないこと。
  中身を直すときは docs/experiment-forms.md を直して、
  python tools/gen-forms-print.py を実行し直す。
  もとの md のハッシュ: %s
-->
<html lang="ja">
<head>
<meta charset="utf-8">
<title>実験で使う書類(同意書・アンケート)</title>
<style>
  @page { size: A4 portrait; margin: 16mm 15mm; }
  body {
    font-family: "Yu Gothic", "Meiryo", sans-serif;
    font-size: 10pt; line-height: 1.6; color: #000;
    max-width: 180mm; margin: 0 auto; padding: 10mm;
  }
  h1 { font-size: 15pt; border-bottom: 2px solid #000; padding-bottom: 4px; margin: 0 0 10px; }
  h2 { font-size: 13pt; margin: 14px 0 6px; }
  h3 { font-size: 11.5pt; margin: 12px 0 4px; border-left: 4px solid #666; padding-left: 7px; }
  p { margin: 5px 0; }
  ul { margin: 5px 0 5px 1.1em; padding: 0; }
  li { margin: 2px 0; }
  code { font-family: inherit; background: #eee; padding: 0 3px; }
  .note { background: #f4f4f4; border-left: 3px solid #999; padding: 6px 10px; margin: 8px 0; font-size: 9.5pt; }
  /* 署名欄や記入欄が紙の境目で割れないようにする。
     とくに同意書は 2 枚にまたがるので、署名が分断されると書けなくなる */
  .fill { border: 1px solid #000; padding: 7px 10px; margin: 8px 0; page-break-inside: avoid; }
  table, .note { page-break-inside: avoid; }
  h1, h2, h3 { page-break-after: avoid; }
  table { border-collapse: collapse; width: 100%%; margin: 8px 0; }
  th, td { border: 1px solid #000; padding: 5px 7px; text-align: left; font-weight: normal; }
  th { background: #eee; }
  .pagebreak { page-break-after: always; }
  .toolbar { background: #fffbe6; border: 1px solid #e0c000; padding: 8px 12px; margin-bottom: 12px; font-size: 9.5pt; }
  @media print { .toolbar { display: none; } body { padding: 0; } }
</style>
</head>
<body>
<div class="toolbar">
  <b>Ctrl+P で印刷してください。</b>A4・縦。1 枚目=同意書 / 2 枚目=事前アンケート / 3 枚目=事後アンケート。<br>
  ⬜ で囲まれたところは、印刷する前に docs/experiment-forms.md で埋めてください
  (氏名・連絡先・保存期間など)。
</div>
%s
</body>
</html>
""" % (digest, convert(body))

io.open(OUT, "w", encoding="utf-8", newline="\n").write(html)
print("書き出しました: docs/forms-print.html")
print("もとの md のハッシュ:", digest)
