# -*- coding: utf-8 -*-
"""実験当日の記録用紙(Excel)を作る。

    python tools/gen-record-sheet.py

【スクリプトにした理由】記録用紙は実験設計が変わるたびに作り直している
(試行数・テンポ・参加者 ID の形は何度も変わった)。手で直していると
「古い版を印刷して当日に気づく」という失敗が起きる。設計の数値をこの
ファイルの先頭に集め、docs/experiment-script.md と突き合わせやすくする。

【正本の関係】
  手順の正本 = docs/experiment-script.md
  この用紙   = それを当日書き込める形にしたもの
数字が食い違ったら手順書が正しい。
"""
import datetime
from openpyxl import Workbook
from openpyxl.styles import Font, PatternFill, Alignment, Border, Side
from openpyxl.worksheet.pagebreak import Break

# ---- 実験設計(手順書と揃えること)----
TEMPOS = [60, 120, 180, 240]          # 調査 2 のテンポ
SCALE_ROUNDS = 2                       # 調査 2 の周回数(2 周目は逆順)
SONGS = ["ロング ロング アゴー", "かわいいオーガスティン"]
BUILTIN_SONG_COUNT = 7                 # 曲一覧に出るはずの数
TOTAL_TRIALS = 1 + len(TEMPOS) * SCALE_ROUNDS + len(SONGS)   # = 11

YELLOW = PatternFill("solid", start_color="FFF9C4")  # 手で書くところ
GREY   = PatternFill("solid", start_color="EEEEEE")  # 表の見出し
THIN   = Side(style="thin", color="999999")
BOX    = Border(left=THIN, right=THIN, top=THIN, bottom=THIN)


def put(ws, row, col, value, *, bold=False, size=11, fill=None, box=False, wrap=False):
    c = ws.cell(row=row, column=col, value=value)
    c.font = Font(name="Yu Gothic UI", size=size, bold=bold)
    if fill: c.fill = fill
    if box: c.border = BOX
    c.alignment = Alignment(vertical="center", wrap_text=wrap)
    return c


def header(ws, row, labels, widths=None):
    for i, label in enumerate(labels):
        put(ws, row, 2 + i, label, bold=True, size=10, fill=GREY, box=True)
    return row + 1


def blanks(ws, row, count, start_col):
    """書き込む空欄(黄色)を横に並べる"""
    for c in range(start_col, start_col + count):
        put(ws, row, c, None, fill=YELLOW, box=True)


def build_sheet(wb, title, number):
    ws = wb.create_sheet(title)
    ws.column_dimensions["A"].width = 2
    for col, w in zip("BCDEFGH", [30, 20, 14, 14, 12, 12, 34]):
        ws.column_dimensions[col].width = w

    put(ws, 2, 2, f"記録用紙 — {title}", bold=True, size=16)

    put(ws, 4, 2, "参加者番号", bold=True)
    put(ws, 4, 4, number, fill=YELLOW, box=True)
    put(ws, 4, 5, f"← {TOTAL_TRIALS} 回ともこの番号を入れます(それだけ)", size=10)
    put(ws, 5, 2, "実施日", bold=True); blanks(ws, 5, 1, 4)
    put(ws, 5, 5, "開始", size=10); blanks(ws, 5, 1, 6)
    put(ws, 5, 7, "終了", size=10); blanks(ws, 5, 1, 8)

    put(ws, 7, 2, "テンポの順番", bold=True)
    put(ws, 7, 4, " → ".join(str(t) for t in TEMPOS)
        + "  のあと  " + " → ".join(str(t) for t in reversed(TEMPOS)), size=10)
    put(ws, 8, 4, "全員同じ順番です(振り分けはありません)", size=9)

    r = 10
    put(ws, r, 2, "開始前の確認", bold=True, size=13); r += 1
    for item in [
        "同意書に署名をもらった(録画の欄も含めて)",
        "録画を開始した(本人が希望しなければ × )",
        "画面に「処理速度 ◯ fps」が出ている",
        "設定が共通(判定対象=両手 / 判定不能は無視 / フィードバック音 ON)",
        f"曲一覧が {BUILTIN_SONG_COUNT} 曲で、acc- で始まる追加曲が残っていない",
        f"メトロノームを用意した({' / '.join(str(t) for t in TEMPOS)} が出せる)",
    ]:
        put(ws, r, 3, None, fill=YELLOW, box=True)
        put(ws, r, 4, item, size=10); r += 1

    r += 1
    put(ws, r, 2, "手の大きさ・ピアノの経験", bold=True, size=13); r += 1
    for label, unit in [
        ("手を広げたときの横幅(親指〜小指の先)", "cm"),
        ("処理速度 fps(弾いている最中に読む)", "fps"),
        ("何年くらい弾いていたか(参考・空欄可)", "年くらい"),
        ("最後に弾いたのはいつ頃か(参考・空欄可)", ""),
    ]:
        put(ws, r, 2, label, size=10)
        put(ws, r, 5, None, fill=YELLOW, box=True)
        if unit: put(ws, r, 6, unit, size=9)
        r += 1

    # ---- 調査 1 ----
    r += 1
    put(ws, r, 2, "調査 1:同じ音を指 1〜5 で(1 回・「実験: 記録のみ」タブ)", bold=True, size=13); r += 1
    put(ws, r, 2, "★ 打鍵が 40 でない、または音ミスが 0 でないときは、この回は分析に使えません。"
                  "休ませてもう一度弾いてもらってください", size=9); r += 1
    r = header(ws, r, ["順", "打鍵(40 か)", "音ミス(0 か)", "使える", "保存した", "気づいたこと"])
    for label in ["1", "やり直し"]:
        put(ws, r, 2, label, size=10, box=True); blanks(ws, r, 5, 3); r += 1

    # ---- 調査 2 ----
    r += 1
    put(ws, r, 2, f"調査 2:音階を速さを変えて({len(TEMPOS) * SCALE_ROUNDS} 回・「実験: 記録のみ」タブ)",
        bold=True, size=13); r += 1
    put(ws, r, 2, "メトロノームにぴったり合っていなくて大丈夫(実際に弾いた速さは後から計算します)",
        size=9); r += 1
    r = header(ws, r, ["順", "テンポ", "打鍵(15 か)", "音ミス(0 か)", "保存した", "", "気づいたこと"])
    n = 1
    for rnd in range(SCALE_ROUNDS):
        order = TEMPOS if rnd == 0 else list(reversed(TEMPOS))
        for t in order:
            put(ws, r, 2, f"{n}", size=10, box=True)
            put(ws, r, 3, f"♩={t}" + ("" if rnd == 0 else "  (2 周目)"), size=10, box=True)
            blanks(ws, r, 3, 4)
            put(ws, r, 8, None, fill=YELLOW, box=True)
            r += 1; n += 1

    # ---- 調査 3 ----
    r += 1
    put(ws, r, 2, f"調査 3:曲で確かめる({len(SONGS)} 回・「P4: 練習」タブ)", bold=True, size=13); r += 1
    put(ws, r, 2, "★ ここだけ練習タブです(フィードバックあり)", size=9); r += 1
    r = header(ws, r, ["順", "曲", "打鍵", "音ミス", "運指ミス", "判定不能", "気づいたこと"])
    for i, song in enumerate(SONGS, 1):
        put(ws, r, 2, str(i), size=10, box=True)
        put(ws, r, 3, song, size=10, box=True)
        blanks(ws, r, 5, 4); r += 1

    # ---- 聞き取り ----
    r += 2
    put(ws, r, 2, "聞き取り(終わってから)", bold=True, size=13); r += 1
    for q in ["アプリの判定で「それは違う」と思ったところ",
              "弾きにくかったところ",
              "楽譜や指番号は見やすかったか"]:
        put(ws, r, 2, q, size=10); r += 1
        for c in range(2, 9): put(ws, r, c, None, fill=YELLOW, box=True)
        r += 1

    put(ws, r, 2, "気づいたこと(様子・手の形・爪の長さ・言われたこと)", bold=True, size=11); r += 1
    for _ in range(2):
        for c in range(2, 9): put(ws, r, c, None, fill=YELLOW, box=True)
        r += 1

    # ---- 終了時 ----
    r += 1
    put(ws, r, 2, "終了時の確認", bold=True, size=13); r += 1
    for item in [
        f"JSON を {TOTAL_TRIALS} 個すべて保存した"
        f"(調査1={1} + 調査2={len(TEMPOS)*SCALE_ROUNDS} + 調査3={len(SONGS)})",
        "JSON と動画を experiment-logs/ の中に移した(公開リポジトリに入れない)",
        "録画を止めて、ファイルがあることを確認した",
        "事前・事後アンケートと同意書を回収した",
    ]:
        put(ws, r, 3, None, fill=YELLOW, box=True)
        put(ws, r, 4, item, size=10); r += 1

    ws.page_setup.paperSize = ws.PAPERSIZE_A4
    ws.page_setup.orientation = "portrait"
    ws.sheet_properties.pageSetUpPr.fitToPage = True
    ws.page_setup.fitToWidth = 1
    ws.page_setup.fitToHeight = 0
    return ws


def build_usage(ws):
    ws.column_dimensions["A"].width = 2
    ws.column_dimensions["B"].width = 100
    put(ws, 2, 2, "使い方", bold=True, size=16)
    lines = [
        "",
        "1. 下のタブで、その人のシートを開きます(通し練習 / 1人目 〜 4人目)。",
        "2. いちばん上の「参加者番号」を確かめます。",
        f"3. アプリの参加者 ID には、{TOTAL_TRIALS} 回とも**この番号だけ**を入れます。",
        "",
        "   黄色 = 手で書くところ    灰色 = 表の見出し",
        "",
        f"■ 1 人につき {TOTAL_TRIALS} 回弾いてもらいます",
        f"   調査 1(指 1〜5)      1 回   40 打鍵   記録のみタブ",
        f"   調査 2(音階)         {len(TEMPOS)*SCALE_ROUNDS} 回   各 15 打鍵  記録のみタブ",
        f"   調査 3(曲)           {len(SONGS)} 回   68 / 48 打鍵  練習タブ",
        "",
        "■ 調査 2 のテンポ",
        f"   1 周目  {' → '.join(str(t) for t in TEMPOS)}",
        f"   2 周目  {' → '.join(str(t) for t in reversed(TEMPOS))}",
        "   全員同じ順番です。逆順でもう 1 周するのは、どのテンポも前半と後半で",
        "   1 回ずつ弾いてもらうためです(慣れや手のずれを打ち消すため)。",
        "",
        "■ 調査 1 でいちばん大事なこと",
        "   打鍵が 40 ちょうど、音ミスが 0 でないと、その回は分析に使えません。",
        "   1 小節のなかが全部同じ音なので、押す回数がずれても音としては現れず、",
        "   指の推定が正しくても「隣の指と間違えた」として記録されてしまうためです。",
        "",
        "■ 印刷",
        "   各タブを A4 縦で 1 枚ずつ。横幅は 1 ページに収まるようにしてあります。",
        "",
        f"(このファイルは tools/gen-record-sheet.py で作りました。"
        f"作成日 {datetime.date.today().isoformat()})",
    ]
    for i, line in enumerate(lines):
        put(ws, 3 + i, 2, line, size=11, bold=line.startswith("■"))


def main():
    wb = Workbook()
    build_usage(wb.active)
    wb.active.title = "使い方"
    build_sheet(wb, "通し練習", 99)
    for i in range(1, 5):
        build_sheet(wb, f"{i}人目", i)
    out = "docs/experiment-record-sheet.xlsx"
    wb.save(out)
    print(f"書き出しました: {out}")
    print(f"1 人 {TOTAL_TRIALS} 試行 / 調査 2 は {len(TEMPOS)}テンポ × {SCALE_ROUNDS}周")


if __name__ == "__main__":
    main()
