# 判定精度の測定に使うパターンを作る(運指付き MusicXML)
#
# 卒業研究の評価で「アプリがどのくらい正しく指を判定できるか」を測るためのもの。
# 曲ではなく、条件を分けた短い練習パターン。右手のみ・ハ長調・白鍵のみ。
#
# 【2026-12-14 に設計変更】指導教員との相談で、アプリあり/なしの比較をやめ、
# 研究全体が「アプリは指づかいを正しく当てられるか」の検証になった(仕様書 8.3)。
#   旧: A 単音 / B 和音 / C 指くぐり × わざと違う指(ng)版
#   新: 調査 1 指 1〜5 / 調査 2 音階(+ B 和音は予備として残す)
# A・C と ng 版はもう作らない(gakufu/ と gakufu/print-only/ のファイルは
# 当時の記録として残してあるが、曲一覧には入れない)。
#
# 条件:
#   調査 1  中央ド(C4)から 1 オクターブ上のド(C5)の白鍵 8 音を、各音につき
#           指 1→2→3→4→5 で 1 回ずつ。40 打鍵。どの指をどの指と取り違えるか(混同行列)
#   調査 2  ハ長調の音階(C4〜C5)の上行 + 下行。15 打鍵。
#           これをテンポを変えて複数回弾き、速さと精度の関係を見る
#   B 和音  ドミソ(1-3-5)とレファ(2-4)。使っていない指が重なる場面(予備)
#
# 実行: python tools/gen-accuracy-patterns.py   (gakufu/ に書き出す)
import io, os

# 中央ド(C4=60)から 1 オクターブ上のド(C5=72)まで + B 和音で使う C5〜C6
NAMES = {60:("C",4),62:("D",4),64:("E",4),65:("F",4),67:("G",4),69:("A",4),71:("B",4),
         72:("C",5),74:("D",5),76:("E",5),77:("F",5),79:("G",5),81:("A",5),83:("B",5),84:("C",6)}
JP = {60:"ド4",62:"レ4",64:"ミ4",65:"ファ4",67:"ソ4",69:"ラ4",71:"シ4",
      72:"ド5",74:"レ5",76:"ミ5",77:"ファ5",79:"ソ5",81:"ラ5",83:"シ5",84:"ド6"}
TYPE = {1:"quarter", 2:"half", 4:"whole"}

# 【反復記号は使わない】変換(仕様書 8.2)は <repeat> を読まないので展開されず、
# 打鍵数が合わなくなる。繰り返しは小節をそのまま並べて書き出す。
#
# 音の長さは 1 拍 / 2 拍 / 4 拍だけで組むこと(TYPE に 3 拍が無く、付点には <dot/> も要る)。

# 各小節 = [(音のリスト, 指のリスト, 長さ)] 。和音は音が複数

# ---- 調査 1: 同じ音を指 1〜5 で ----
#
# 【拍子を 5/4 にする理由】1 小節 = 1 つの音 × 5 本の指 にすると
# 「小節が変わったら音が変わる」ので弾く人が迷わない。
# 4/4 だと音の切れ目と小節がずれて、どこまでが同じ音か分からなくなる。
OCTAVE = [60, 62, 64, 65, 67, 69, 71, 72]   # ド レ ミ ファ ソ ラ シ ド(白鍵のみ)
FINGERS_BARS = [[([m], [f], 1) for f in (1, 2, 3, 4, 5)] for m in OCTAVE]  # 8 小節 × 5 打鍵

# ---- 調査 2: ハ長調 1 オクターブの音階(上行 + 下行) ----
#
# 標準的な右手の運指。親指のくぐり / 指またぎがそれぞれ 1 回ずつ入る。
#   上行 1 2 3 1 2 3 4 5  … ファ(指1)で親指をミの下にくぐらせる
#   下行 4 3 2 1 3 2 1    … ミ(指3)で中指を親指の上にまたがせる
#   (下行の本来の運指は 5 4 3 2 1 3 2 1 だが、先頭の 5 は上行の最後と同じ打鍵)
SCALE_BARS = [
    [([60],[1],1), ([62],[2],1), ([64],[3],1), ([65],[1],1)],   # ファで親指をくぐらせる
    [([67],[2],1), ([69],[3],1), ([71],[4],1), ([72],[5],1)],
    [([71],[4],1), ([69],[3],1), ([67],[2],1), ([65],[1],1)],
    [([64],[3],1), ([62],[2],1), ([60],[1],2)],                 # ミで指をまたがせ、最後のドは2拍
]

# ---- B 和音(予備) ----
#
# 調査 1・2 と調査 3 の課題曲はすべて単音なので、和音の精度を測る場面が他に無い。
# 時間に余裕があるときだけ使う。曲一覧には残す(仕様書 8.3)。
B_FIG = [
    [([72,76,79],[1,3,5],2), ([74,77],[2,4],2)],
    [([72,76,79],[1,3,5],2), ([74,77],[2,4],2)],
]
B_BARS = B_FIG * 3 + [[([72,76,79],[1,3,5],4)]]  # 10x3 + 3 = 33 打鍵

# (曲名, ファイル名, 小節, 1小節の拍数, 同じ音の弾き直しを許すか)
#
# **曲名は手順書の表記と一致させること。**アプリの曲一覧にこの名前が出るので、
# ずれていると当日に曲を選び間違える。
PATTERNS = [
    ("調査 1 指 1〜5", "acc-fingers", FINGERS_BARS, 5, True),
    ("調査 2 音階",   "acc-scale",   SCALE_BARS,   4, False),
    ("B 和音",        "acc-b-chord", B_BARS,       4, False),
]


def check(name, bars, beats_per_bar, allow_restrike):
    """書き出す前の自己検算。ここで落ちたら MusicXML は作らない"""
    errs = []
    for i, bar in enumerate(bars, 1):
        beats = sum(d for _m, _f, d in bar)
        if beats != beats_per_bar:
            errs.append(f"{i}小節目が {beats} 拍(この曲は {beats_per_bar} 拍)")
        for midis, fingers, _d in bar:
            if len(midis) != len(fingers):
                errs.append(f"{i}小節目: 音の数と指の数が違う")
            for f in fingers:
                if f not in (1, 2, 3, 4, 5):
                    errs.append(f"{i}小節目: 指番号が 1〜5 でない {f}")
            for m in midis:
                if m not in NAMES:
                    errs.append(f"{i}小節目: 未対応の音 {m}")
    flat = [(ms, fs) for bar in bars for ms, fs, _ in bar]
    # 隣り合う単音が同じ高さ(弾き直し)になっていないか。
    # **調査 1 はこれを意図的にやる**(同じ音を 5 本の指で押すのが目的)ので除外する
    if not allow_restrike:
        for (m1, f1), (m2, f2) in zip(flat, flat[1:]):
            if len(m1) == 1 and len(m2) == 1 and m1 == m2 and f1 != f2:
                errs.append(f"{JP[m1[0]]} を違う指で弾き直している(不自然)")
    # 【和音の中だけ】同じ指を 2 回使っていないか / 高い音ほど指番号が大きいか。
    # どちらも破ると物理的に弾けない。単音の連なりには適用しない(手の移動で普通に起きる)
    for i, bar in enumerate(bars, 1):
        for midis, fingers, _d in bar:
            if len(midis) < 2:
                continue
            if len(set(fingers)) != len(fingers):
                errs.append(f"{i}小節目: 和音の中で同じ指を 2 回使っている {fingers}")
            pairs = sorted(zip(midis, fingers))
            if [f for _m, f in pairs] != sorted(f for _m, f in pairs):
                errs.append(f"{i}小節目: 和音の中で指が交差している(右手では弾けない) {fingers}")
    notes = sum(len(ms) for ms, _ in flat)
    print(f"--- {name}: 打鍵 {notes} / 小節 {len(bars)} / {beats_per_bar}拍子")
    print("   ", " ".join("+".join(JP[m] for m in ms) + f"({''.join(map(str,fs))})" for ms, fs in flat))
    if errs:
        print("    ★エラー:", errs)
    return errs


def musicxml(title, bars, beats_per_bar):
    out = ['<?xml version="1.0" encoding="UTF-8"?>',
           '<!DOCTYPE score-partwise PUBLIC "-//Recordare//DTD MusicXML 3.1 Partwise//EN" '
           '"http://www.musicxml.org/dtds/partwise.dtd">',
           '<score-partwise version="3.1">',
           f"  <work><work-title>{title}</work-title></work>",
           '  <part-list><score-part id="P1"><part-name>Piano</part-name></score-part></part-list>',
           '  <part id="P1">']
    for i, bar in enumerate(bars, 1):
        out.append(f'    <measure number="{i}">')
        if i == 1:
            # 【拍子は変換に影響しない】convertMusicXml は <time> を読まない。
            # 画面(OSMD)と印刷する紙にだけ効く。だから拍子が違っていても
            # ユニットテストでは気付けない。生成 XML の <beats> をテストで見ること
            out.append("      <attributes><divisions>1</divisions>"
                       "<key><fifths>0</fifths></key>"
                       f"<time><beats>{beats_per_bar}</beats><beat-type>4</beat-type></time>"
                       "<staves>1</staves>"
                       '<clef number="1"><sign>G</sign><line>2</line></clef></attributes>')
        for midis, fingers, dur in bar:
            for j, (m, f) in enumerate(zip(midis, fingers)):
                step, octv = NAMES[m]
                chord = "<chord/>" if j > 0 else ""
                out.append("      <note>" + chord +
                           f"<pitch><step>{step}</step><octave>{octv}</octave></pitch>"
                           f"<duration>{dur}</duration><voice>1</voice><type>{TYPE[dur]}</type>"
                           "<staff>1</staff>"
                           f"<notations><technical><fingering>{f}</fingering></technical></notations>"
                           "</note>")
        out.append("    </measure>")
    out += ["  </part>", "</score-partwise>"]
    return "\n".join(out) + "\n"


ok = True
for title, fname, bars, beats_per_bar, allow_restrike in PATTERNS:
    if check(title, bars, beats_per_bar, allow_restrike):
        ok = False
        continue
    io.open(os.path.join("gakufu", fname + ".musicxml"), "w", encoding="utf-8", newline="\n").write(
        musicxml(title, bars, beats_per_bar))

print("検算:", "OK" if ok else "エラーあり")
print()
print("次にやること: 変換して src/songs/*.json を作り直す")
print("  node tools/musicxml2json.mjs gakufu/acc-fingers.musicxml --id acc-fingers "
      "--difficulty 1 --out src/songs/acc-fingers.json")
print("  node tools/musicxml2json.mjs gakufu/acc-scale.musicxml --id acc-scale "
      "--difficulty 1 --out src/songs/acc-scale.json")
