# 実験用の課題曲 A / B を作る(運指付き MusicXML)
# 条件: ハ長調・4/4・8小節・右手のみ・白鍵のみ・同じリズム・同じ位置で2回のポジション移動
import io, json

# MIDI -> (step, octave)。白鍵のみ
NAMES = {60: ("C", 4), 67: ("G", 4),
         72: ("C", 5), 74: ("D", 5), 76: ("E", 5), 77: ("F", 5), 79: ("G", 5),
         81: ("A", 5), 83: ("B", 5), 84: ("C", 6)}
JP = {60: "ド4", 67: "ソ4",
      72: "ド", 74: "レ", 76: "ミ", 77: "ファ", 79: "ソ", 81: "ラ", 83: "シ", 84: "ド6"}

# 左手(全音符 1 小節 1 音)。ド4=指5 / ソ4=指1 の固定ポジションで、手を動かさない
LEFT = [(60,5), (67,1), (60,5), (67,1), (67,1), (60,5), (67,1), (60,5)]
L_POS = {60: 5, 67: 1}

# ポジション(その手の置き場所)。運指が正しいかの検算に使う
C_POS = {72: 1, 74: 2, 76: 3, 77: 4, 79: 5}      # ド〜ソに 1〜5
G_POS = {79: 1, 81: 2, 83: 3, 84: 4}             # ソ〜ド に 1〜4

# 各小節: [(midi, finger, 長さ(4分音符=1), どのポジションか)]
SONG_A = [
    [(72,1,1,"C"), (74,2,1,"C"), (76,3,1,"C"), (77,4,1,"C")],
    [(79,5,1,"C"), (77,4,1,"C"), (76,3,1,"C"), (74,2,1,"C")],
    [(72,1,1,"C"), (74,2,1,"C"), (77,4,1,"C"), (76,3,1,"C")],   # 小節末が ミ(指3)
    [(79,1,1,"G"), (81,2,1,"G"), (83,3,1,"G"), (84,4,1,"G")],   # 移動1: ミ→ソ と 3度跳ぶ間に手を右へ
    [(79,1,1,"G"), (84,4,1,"G"), (83,3,1,"G"), (81,2,1,"G")],   # 小節末が ラ(指2)
    [(76,3,1,"C"), (77,4,1,"C"), (74,2,1,"C"), (72,1,1,"C")],   # 移動2: ラ→ミ と 4度跳ぶ間に手を左へ
    [(76,3,1,"C"), (79,5,1,"C"), (77,4,1,"C"), (74,2,1,"C")],
    [(72,1,4,"C")],
]
SONG_B = [
    [(76,3,1,"C"), (72,1,1,"C"), (77,4,1,"C"), (74,2,1,"C")],
    [(77,4,1,"C"), (76,3,1,"C"), (74,2,1,"C"), (72,1,1,"C")],
    [(74,2,1,"C"), (79,5,1,"C"), (77,4,1,"C"), (76,3,1,"C")],   # 小節末が ミ(指3)
    [(79,1,1,"G"), (83,3,1,"G"), (81,2,1,"G"), (84,4,1,"G")],   # 移動1
    [(83,3,1,"G"), (79,1,1,"G"), (84,4,1,"G"), (81,2,1,"G")],   # 小節末が ラ(指2)
    [(76,3,1,"C"), (74,2,1,"C"), (77,4,1,"C"), (72,1,1,"C")],   # 移動2
    [(77,4,1,"C"), (76,3,1,"C"), (79,5,1,"C"), (74,2,1,"C")],
    [(72,1,4,"C")],
]

TYPE = {1: "quarter", 2: "half", 4: "whole"}


def check(name, song):
    """作った曲が条件を満たしているか検算する(手で書いた表の打ち間違いを防ぐ)"""
    errs = []
    for i, m in enumerate(song, 1):
        beats = sum(n[2] for n in m)
        if beats != 4:
            errs.append(f"{i}小節目の長さが {beats} 拍(4 拍でない)")
        for midi, finger, _dur, pos in m:
            table = C_POS if pos == "C" else G_POS
            if table.get(midi) != finger:
                errs.append(f"{i}小節目 {JP[midi]} の指{finger} が {pos}ポジションと合わない")
    if len(LEFT) != len(song):
        errs.append("左手の小節数が右手と合わない")
    for i, (midi, finger) in enumerate(LEFT, 1):
        if L_POS.get(midi) != finger:
            errs.append(f"左手 {i}小節目の指{finger} がポジションと合わない")
    notes = [n for m in song for n in m]
    # 隣り合う音が同じ高さだと「同じ鍵盤を違う指で弾き直す」不自然な形になるので禁止する
    for a, b in zip(notes, notes[1:]):
        if a[0] == b[0]:
            errs.append(f"{JP[a[0]]} が続けて 2 回出てくる(指{a[1]}→指{b[1]})。弾き直しは不自然")
    fingers = [n[1] for n in notes]
    midis = [n[0] for n in notes]
    # ポジションが切り替わる箇所
    shifts = sum(1 for a, b in zip(notes, notes[1:]) if a[3] != b[3])
    print(f"--- {name}: {len(notes)}音 / 音域 {JP[min(midis)]}〜{JP[max(midis)]} / 移動 {shifts}回")
    print("    指の使用回数:", {f: fingers.count(f) for f in sorted(set(fingers))})
    print("    音の並び:", " ".join(JP[n[0]] for n in notes))
    print("    指の並び:", "".join(str(n[1]) for n in notes))
    print("    左手:", " ".join(f"{JP[m]}(指{f})" for m, f in LEFT))
    if errs:
        print("    ★エラー:", errs)
    return errs


def musicxml(title, song):
    out = []
    out.append('<?xml version="1.0" encoding="UTF-8"?>')
    out.append('<!DOCTYPE score-partwise PUBLIC "-//Recordare//DTD MusicXML 3.1 Partwise//EN" '
               '"http://www.musicxml.org/dtds/partwise.dtd">')
    out.append('<score-partwise version="3.1">')
    out.append(f"  <work><work-title>{title}</work-title></work>")
    out.append('  <part-list><score-part id="P1"><part-name>Piano</part-name></score-part></part-list>')
    out.append('  <part id="P1">')
    for i, m in enumerate(song, 1):
        out.append(f'    <measure number="{i}">')
        if i == 1:
            out.append("      <attributes><divisions>1</divisions>"
                       "<key><fifths>0</fifths></key>"
                       "<time><beats>4</beats><beat-type>4</beat-type></time>"
                       "<staves>2</staves>"
                       "<clef number=\"1\"><sign>G</sign><line>2</line></clef>"
                       # 左手もト音記号にする(参加者がヘ音記号を読めない可能性があるため)。
                       # 左右の判定は staff 番号で行われるので、記号を変えても左手のままになる
                       "<clef number=\"2\"><sign>G</sign><line>2</line></clef></attributes>")
        for midi, finger, dur, _pos in m:
            step, octv = NAMES[midi]
            out.append("      <note>"
                       f"<pitch><step>{step}</step><octave>{octv}</octave></pitch>"
                       f"<duration>{dur}</duration><voice>1</voice><type>{TYPE[dur]}</type>"
                       "<staff>1</staff>"
                       f"<notations><technical><fingering>{finger}</fingering></technical></notations>"
                       "</note>")
        # 左手(staff 2)。小節の頭に戻してから書く
        out.append("      <backup><duration>4</duration></backup>")
        lmidi, lfinger = LEFT[i - 1]
        lstep, loct = NAMES[lmidi]
        out.append("      <note>"
                   f"<pitch><step>{lstep}</step><octave>{loct}</octave></pitch>"
                   "<duration>4</duration><voice>5</voice><type>whole</type>"
                   "<staff>2</staff>"
                   f"<notations><technical><fingering>{lfinger}</fingering></technical></notations>"
                   "</note>")
        out.append("    </measure>")
    out.append("  </part>")
    out.append("</score-partwise>")
    return "\n".join(out) + "\n"


ok = True
for title, song, fname in [("課題曲A", SONG_A, "task-a.musicxml"),
                           ("課題曲B", SONG_B, "task-b.musicxml")]:
    if check(title, song):
        ok = False
    io.open(fname, "w", encoding="utf-8", newline="\n").write(musicxml(title, song))
print("検算:", "OK" if ok else "エラーあり")
