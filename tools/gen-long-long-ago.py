# 「ロング ロング アゴー」(ベイリー作曲)の右手を MusicXML にする
#
# 開発者が撮影した教本の写真から、1 音ずつ読み取って書き起こしたもの。
# 右手(上段)のみ。左手(下段)は運指番号がほとんど印刷されていないため含めない。
#
# 曲そのもの(ベイリー 1797-1839)は著作権が切れている。ここに入れるのは
# 右手の旋律と運指だけなので、教本の編曲(左手の伴奏)は含まない。
#
# 実行: python tools/gen-long-long-ago.py   (gakufu/ に書き出す)
import io, os

NAMES = {72:("C",5),74:("D",5),76:("E",5),77:("F",5),79:("G",5),81:("A",5)}
JP = {72:"ド",74:"レ",76:"ミ",77:"ファ",79:"ソ",81:"ラ"}
# 長さは 8 分音符を 1 とする(divisions=2)
TYPE = {1:("eighth",0), 2:("quarter",0), 4:("half",0), 6:("half",1)}

# (MIDI番号 or None=休符, 指 or None, 長さ)
m1  = [(72,1,2),(72,1,1),(74,2,1),(76,3,2),(76,2,1),(77,3,1)]   # ド|ドレ|ミ|ミファ ※ミで指かえ 3→2
m2  = [(79,4,2),(81,5,1),(79,4,1),(76,2,4)]                      # ソ|ラソ|ミー
m3  = [(79,5,2),(77,4,1),(76,3,1),(74,2,4)]                      # ソ|ファミ|レー
m4  = [(77,4,2),(76,3,1),(74,2,1),(72,1,4)]                      # ファ|ミレ|ドー
m7  = [(79,5,2),(77,4,1),(76,3,1),(74,2,2),(76,3,1),(74,2,1)]    # ソ|ファミ|レ|ミレ
m8  = [(72,1,6),(None,None,2)]                                   # ドーー 休

BARS = [m1, m2, m3, m4,
        m1, m2, m7, m8,
        m3, m4, m3, m4,
        m1, m2, m7, m8]

TITLE = "ロング ロング アゴー"
FNAME = "long-long-ago"


def check(bars):
    errs = []
    for i, bar in enumerate(bars, 1):
        n = sum(d for _m, _f, d in bar)
        if n != 8:
            errs.append(f"{i}小節目が 8分音符 {n} 個ぶん(8 でない)")
        for m, f, _d in bar:
            if m is None:
                continue
            if m not in NAMES:
                errs.append(f"{i}小節目: 未対応の音 {m}")
            if f is None or not (1 <= f <= 5):
                errs.append(f"{i}小節目: 運指が不正 {f}")
    notes = sum(1 for bar in bars for m, _f, _d in bar if m is not None)
    print(f"打鍵 {notes} / 小節 {len(bars)}")
    for i, bar in enumerate(bars, 1):
        s = " ".join("休" if m is None else f"{JP[m]}({f})" for m, f, _d in bar)
        print(f"  {i:2d}: {s}")
    if errs:
        print("★エラー:", errs)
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
            out.append("      <attributes><divisions>2</divisions>"
                       "<key><fifths>0</fifths></key>"
                       "<time><beats>4</beats><beat-type>4</beat-type></time>"
                       "<staves>1</staves>"
                       '<clef number="1"><sign>G</sign><line>2</line></clef></attributes>')
        # 8 分音符が 2 つ続くところは連桁(横棒でつなぐ)にする。教本の見た目に合わせる
        beams = [""] * len(bar)
        k = 0
        while k < len(bar) - 1:
            a, b = bar[k], bar[k + 1]
            if a[0] is not None and b[0] is not None and a[2] == 1 and b[2] == 1:
                beams[k], beams[k + 1] = "begin", "end"
                k += 2
            else:
                k += 1
        for (m, f, dur), beam in zip(bar, beams):
            typ, dots = TYPE[dur]
            bm = f'<beam number="1">{beam}</beam>' if beam else ""

            dot = "<dot/>" * dots
            if m is None:
                out.append(f"      <note><rest/><duration>{dur}</duration><voice>1</voice>"
                           f"<type>{typ}</type>{dot}<staff>1</staff></note>")
                continue
            step, octv = NAMES[m]
            out.append("      <note>"
                       f"<pitch><step>{step}</step><octave>{octv}</octave></pitch>"
                       f"<duration>{dur}</duration><voice>1</voice><type>{typ}</type>{dot}"
                       "<staff>1</staff>" + bm +
                       f"<notations><technical><fingering>{f}</fingering></technical></notations>"
                       "</note>")
        out.append("    </measure>")
    out += ["  </part>", "</score-partwise>"]
    return "\n".join(out) + "\n"


errs = check(BARS)
io.open(os.path.join("gakufu", FNAME + ".musicxml"), "w", encoding="utf-8", newline="\n").write(
    musicxml(TITLE, BARS))
print("検算:", "OK" if not errs else "エラーあり")
