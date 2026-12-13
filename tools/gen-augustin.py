# -*- coding: utf-8 -*-
"""かわいいオーガスティン(右手のみ)を MusicXML に書き出す。
写真から読み取った音・指番号をそのまま並べるだけ。"""
import io

q, e, dq = 2, 1, 3   # divisions=2(4分=2)

# 繰り返す形を名前で持つ
A  = [("D",5,4,dq), ("E",5,5,e), ("D",5,4,e), ("C",5,3,e)]   # ♩. ♪♪♪
B  = [("B",4,2,q),  ("G",4,1,q), ("G",4,3,q)]
C  = [("A",4,4,q),  ("D",4,1,q), ("D",4,1,q)]
D  = [("B",4,5,q),  ("G",4,3,q), ("G",4,1,q)]
D2 = [("B",4,5,q),  ("G",4,3,q), ("G",4,3,q)]               # 3 のまま動かない形
E_ = [("B",4,5,q),  ("G",4,3,q), ("G",4,1,e), ("B",4,2,e)]
END= [("G",4,3,q),  None, None]                              # 音 1 つ + 4 分休符 2 つ

MEASURES = [A,B,C,D,  A,B,C,END,  C,D2,C,E_,  A,B,C,END]

TYPE = {1:"eighth", 2:"quarter", 3:"quarter"}   # 3 は付点4分

def note_xml(n):
    if n is None:
        return ('<note><rest/><duration>2</duration><voice>1</voice>'
                '<type>quarter</type><staff>1</staff></note>')
    step, octv, fing, dur = n
    dot = "<dot/>" if dur == 3 else ""
    return ('<note><pitch><step>%s</step><octave>%d</octave></pitch>'
            '<duration>%d</duration><voice>1</voice><type>%s</type>%s<staff>1</staff>'
            '<notations><technical><fingering>%d</fingering></technical></notations></note>'
            % (step, octv, dur, TYPE[dur], dot, fing))

out = io.StringIO()
out.write('<?xml version="1.0" encoding="UTF-8"?>\n')
out.write('<!DOCTYPE score-partwise PUBLIC "-//Recordare//DTD MusicXML 3.1 Partwise//EN" "http://www.musicxml.org/dtds/partwise.dtd">\n')
out.write('<score-partwise version="3.1">\n')
out.write('  <work><work-title>かわいいオーガスティン</work-title></work>\n')
out.write('  <part-list><score-part id="P1"><part-name>Piano</part-name></score-part></part-list>\n')
out.write('  <part id="P1">\n')
for i, bar in enumerate(MEASURES, 1):
    out.write('    <measure number="%d">\n' % i)
    if i in (5, 9, 13):
        # 紙の楽譜と同じ「4 小節で 1 段」にする(見た目だけ。変換は <print> を読まない)
        out.write('      <print new-system="yes"/>\n')
    if i == 1:
        out.write('      <attributes><divisions>2</divisions><key><fifths>1</fifths></key>'
                  '<time><beats>3</beats><beat-type>4</beat-type></time><staves>1</staves>'
                  '<clef number="1"><sign>G</sign><line>2</line></clef></attributes>\n')
    for n in bar:
        out.write('      ' + note_xml(n) + '\n')
    out.write('    </measure>\n')
out.write('  </part>\n</score-partwise>\n')

open(r'C:\Users\nomur\Documents\sotsuken\gakufu\augustin.musicxml','w',encoding='utf-8').write(out.getvalue())

# 検算
tot = sum(1 for bar in MEASURES for n in bar if n)
for i, bar in enumerate(MEASURES, 1):
    s = sum((n[3] if n else 2) for n in bar)
    assert s == 6, "%d 小節目の長さが %d(6 のはず)" % (i, s)
    for n in bar:
        if n: assert 1 <= n[2] <= 5
print("小節数", len(MEASURES), "/ 音数", tot, "/ 長さの検算 OK")
