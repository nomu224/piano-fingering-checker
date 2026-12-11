# 判定精度の測定に使う 3 つのパターンを作る(運指付き MusicXML)
#
# 卒業研究の評価で「アプリがどのくらい正しく指を判定できるか」を測るためのもの。
# 曲ではなく、条件を分けた短い練習パターン。右手のみ・ハ長調・白鍵のみ・4分音符。
#
# 条件:
#   A 単音      5指ポジション固定。手を動かさない。基本性能を測る
#   B 和音      ドミソ(1-3-5)とレファ(2-4)。使っていない指が重なる場面
#   C 指くぐり  1オクターブの上行下行。親指くぐりが入る。最も苦手な場面
#
# 実行: python tools/gen-accuracy-patterns.py   (gakufu/ に書き出す)
import io, json, os

NAMES = {72:("C",5),74:("D",5),76:("E",5),77:("F",5),79:("G",5),81:("A",5),83:("B",5),84:("C",6)}
JP = {72:"ド",74:"レ",76:"ミ",77:"ファ",79:"ソ",81:"ラ",83:"シ",84:"ド6"}
TYPE = {1:"quarter", 2:"half", 4:"whole"}

# 【打鍵数について】混同行列(指定した指 × 推定された指)を作るため、
# 同じ音型を繰り返して各 30 打鍵以上にしてある(P20)。
# **反復記号は使わない。** 変換(仕様書 8.2)は <repeat> を読まないので展開されず、
# 打鍵数が合わなくなる。繰り返しは小節をそのまま並べて書き出す。
#
# 音の長さは 1 拍 / 2 拍 / 4 拍だけで組むこと(TYPE に 3 拍が無く、付点には <dot/> も要る)。

# 各小節 = [(音のリスト, 指のリスト, 長さ)] 。和音は音が複数
A_FIG = [  # 単音 2 小節: ド レ ミ ファ / ソ ファ ミ レ
    [([72],[1],1), ([74],[2],1), ([76],[3],1), ([77],[4],1)],
    [([79],[5],1), ([77],[4],1), ([76],[3],1), ([74],[2],1)],
]
A = A_FIG * 4 + [[([72],[1],4)]]          # 8x4 + 1 = 33 打鍵

B_FIG = [  # 和音 2 小節: ドミソ と レファ を交互に
    [([72,76,79],[1,3,5],2), ([74,77],[2,4],2)],
    [([72,76,79],[1,3,5],2), ([74,77],[2,4],2)],
]
B = B_FIG * 3 + [[([72,76,79],[1,3,5],4)]]  # 10x3 + 3 = 33 打鍵
# ハ長調 1 オクターブの上行・下行。標準的な運指で、親指のくぐり / 指またぎが 2 回入る
#   上行 1 2 3 1 2 3 4 5  … ファ(指1)で親指をミの下にくぐらせる
#   下行 4 3 2 1 3 2 1    … ミ(指3)で中指を親指の上にまたがせる
C_FIG = [
    [([72],[1],1), ([74],[2],1), ([76],[3],1), ([77],[1],1)],   # ファで親指をくぐらせる
    [([79],[2],1), ([81],[3],1), ([83],[4],1), ([84],[5],1)],
    [([83],[4],1), ([81],[3],1), ([79],[2],1), ([77],[1],1)],
    [([76],[3],1), ([74],[2],1), ([72],[1],2)],                 # ミで指をまたがせ、最後のドは2拍
]
C = C_FIG * 2                                # 15x2 = 30 打鍵

# ---- わざと違う指(ng)版 ----
#
# 検出率(アプリが運指ミスに気づけた割合)を測るために、**指定とは違う指で弾いてもらう**。
# 紙に印刷して渡す専用で、**アプリには読み込まない**(読み込むと ng の運指で判定してしまう)。
#
# 【条件】ok と違い、かつ**物理的に弾ける**こと。全部の音を変える必要は無い。
#   ドミソの ok は (1,3,5) だが、「全部の指を変える・重複しない・交差しない」を
#   同時に満たす組み合わせは **存在しない**(1〜5 の昇順 3 つ組を全列挙して確認)。
#
# 【変える音を多くする理由】検出率の分母は「**指示した指 ≠ 譜面の指**」の打鍵だけ。
#   変える音が少ないと分母が足りなくなる。1 条件あたり 4 人合計で 100 打鍵以上を狙う。
#
# 【要・試奏】3 つとも、実際に弾けるか開発者が確かめること。弾けなければその ng は作らない。

A_NG_FIG = [  # 2↔3 と 4↔5 を入れ替え(ド=1 は据え置き)。5 指ポジションのまま
    [([72],[1],1), ([74],[3],1), ([76],[2],1), ([77],[5],1)],
    [([79],[4],1), ([77],[5],1), ([76],[2],1), ([74],[3],1)],
]
A_NG = A_NG_FIG * 4 + [[([72],[1],4)]]

B_NG_FIG = [  # ドミソ (1,3,5)→(2,4,5) / レファ (2,4)→(1,3)
    [([72,76,79],[2,4,5],2), ([74,77],[1,3],2)],
    [([72,76,79],[2,4,5],2), ([74,77],[1,3],2)],
]
B_NG = B_NG_FIG * 3 + [[([72,76,79],[2,4,5],4)]]

C_NG_FIG = [  # 親指のくぐりを 1 音遅らせる(上行 1234-1234 / 下行 321-4321)
    [([72],[1],1), ([74],[2],1), ([76],[3],1), ([77],[4],1)],   # ファまで 1-2-3-4
    [([79],[1],1), ([81],[2],1), ([83],[3],1), ([84],[4],1)],   # ソで親指をくぐらせる
    [([83],[3],1), ([81],[2],1), ([79],[1],1), ([77],[4],1)],   # ファで指 4 をまたがせる
    [([76],[3],1), ([74],[2],1), ([72],[1],2)],
]
C_NG = C_NG_FIG * 2

PATTERNS = [
    # (表示名, ファイル名, ok, ng)。ng が None なら ok だけ作る(試奏で弾けなかったとき)
    ("A-単音", "acc-a-single", A, A_NG),
    ("B-和音", "acc-b-chord", B, B_NG),
    ("C-指くぐり", "acc-c-thumbunder", C, C_NG),
]


def check(name, bars):
    errs = []
    for i, bar in enumerate(bars, 1):
        beats = sum(d for _m, _f, d in bar)
        if beats != 4:
            errs.append(f"{i}小節目が {beats} 拍")
        for midis, fingers, _d in bar:
            if len(midis) != len(fingers):
                errs.append(f"{i}小節目: 音の数と指の数が違う")
            for m in midis:
                if m not in NAMES:
                    errs.append(f"{i}小節目: 未対応の音 {m}")
    # 隣り合う単音が同じ高さ(弾き直し)になっていないか
    flat = [(ms, fs) for bar in bars for ms, fs, _ in bar]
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
    print(f"--- {name}: 打鍵 {notes} / 小節 {len(bars)}")
    print("   ", " ".join("+".join(JP[m] for m in ms) + f"({''.join(map(str,fs))})" for ms, fs in flat))
    if errs:
        print("    ★エラー:", errs)
    return errs


def musicxml(title, bars):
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
            out.append("      <attributes><divisions>1</divisions>"
                       "<key><fifths>0</fifths></key>"
                       "<time><beats>4</beats><beat-type>4</beat-type></time>"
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


def events_of(bars):
    """アプリ(convertMusicXml)と同じ数え方でイベントを並べる。
    イベント = 同時に鳴らす音のまとまり(単音なら 1 音、和音なら複数)。
    ※ 休符や backup があるとこの数え方は使えないが、このパターンには無い"""
    out = []
    for bar in bars:
        for midis, fingers, _d in bar:
            out.append(list(zip(midis, fingers)))
    return out


def ng_table(ok_bars, ng_bars):
    """指示運指の表を作る。検出率の分母(指示した指 != 譜面の指)を
    あとで機械的に数えるために残す。
    【重要】対応づけの鍵は (eventIndex, midi)。打鍵の順番は使えない
    (和音は順不同に達成されるため。src/core/scoreFollower.ts)"""
    a, b = events_of(ok_bars), events_of(ng_bars)
    assert len(a) == len(b), "ok と ng でイベント数が違う"
    rows = []
    for i, (ev_ok, ev_ng) in enumerate(zip(a, b)):
        assert [m for m, _ in ev_ok] == [m for m, _ in ev_ng], f"{i} 番目の音が違う"
        for (m, f_ok), (_m, f_ng) in zip(ev_ok, ev_ng):
            rows.append({"eventIndex": i, "midi": m,
                         "scoreFinger": f_ok, "instructedFinger": f_ng,
                         "changed": f_ok != f_ng})
    return rows


os.makedirs(os.path.join("gakufu", "print-only"), exist_ok=True)

ok = True
table = {}
for title, fname, bars, ng in PATTERNS:
    if check(title, bars):
        ok = False
    io.open(os.path.join("gakufu", fname + ".musicxml"), "w", encoding="utf-8", newline="\n").write(
        musicxml(title, bars))
    if ng is None:
        print("    ng: 作らない(試奏で弾けなかった条件)")
        continue
    if check(title + "(わざと違う指)", ng):
        ok = False
    rows = ng_table(bars, ng)
    changed = sum(1 for r in rows if r["changed"])
    print(f"    ng: 指を変えた音 {changed} / {len(rows)}  -> 4 人で {changed * 4} 打鍵")
    if changed == 0:
        print("    ★エラー: ok と同じ運指になっている")
        ok = False
    # ng は別フォルダへ。当日に誤ってアプリへ読み込む事故を防ぐ
    io.open(os.path.join("gakufu", "print-only", fname + "-ng.musicxml"),
            "w", encoding="utf-8", newline="\n").write(
        musicxml(title + "(わざと違う指)", ng))
    table[fname] = rows

# 指示運指の表。**実験後の集計(検出率の分母)で使うので消さないこと**
io.open(os.path.join("gakufu", "print-only", "acc-ng-fingering.json"),
        "w", encoding="utf-8", newline="\n").write(
    json.dumps(table, ensure_ascii=False, indent=2) + "\n")

print("検算:", "OK" if ok else "エラーあり")
