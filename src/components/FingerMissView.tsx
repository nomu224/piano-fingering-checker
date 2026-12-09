// ミスした指の表示(仕様書 F-12)
//
// その曲で運指ミスが起こりうる手の指を並べて表示し、ミスがあった指に色を付ける。
// 文字(「正解 1 / 実際 3」)だけでは、和音や両手のときに
// どの指が違ったのか直感的に分からないため。
//
// 【出す手は呼び出し側が決める】右手だけの曲や「右手のみ」の設定では、
// 左手は一度も色がつかず読み飛ばす手間になるだけなので出さない(visibleHands / 仕様書 F-12)。
//
// 【描き方】手全体は描かず、第 2 関節あたりで切った指先を縦長の丸で表す。
// 左手は親指が右端、右手は親指が左端に来るよう並べる(中央に親指が寄る=実際の手と同じ配置)。
//
// 【色だけに頼らない】緑と赤は色覚によって見分けにくい組み合わせなので、
// 色に加えて「塗り / 枠線」という形の違いと、指番号でも区別できるようにしている。
// 指の入れ替わり(2 と 3 を逆に弾く)では同じ指が「正解」と「実際」の両方になるため、
// 塗り(実際)と枠(正解)を別々に使うことで 1 本の指に重ねて表せる。

import type { FingerNumber, Hand } from "../core/types";
import { noteName } from "../midi/virtualKeyboard";
import type { FingerMiss, HandMisses } from "./fingerMiss";

/** 実際に使った指の色(塗り) */
const ACTUAL_COLOR = "#ef5350";
/** 譜面が指定していた指の色(枠線) */
const EXPECTED_COLOR = "#4caf50";
/** ミスしていない指 */
const PLAIN_COLOR = "#555";

/** キャプションの行数の上限(増えすぎて枠からはみ出さないように) */
const MAX_CAPTION_LINES = 3;

/** 指先の形: 幅・長さ・下端のずれ(親指は短く、少し下にずれる) */
const FINGER_SHAPES: { length: number; dropY: number }[] = [
  { length: 22, dropY: 8 }, // 1 親指
  { length: 34, dropY: 0 }, // 2 人差し指
  { length: 38, dropY: 0 }, // 3 中指
  { length: 34, dropY: 0 }, // 4 薬指
  { length: 26, dropY: 2 }, // 5 小指
];

const FINGER_W = 13;
const FINGER_GAP = 4;
/** 片手ぶんの幅 */
const HAND_W = FINGER_SHAPES.length * (FINGER_W + FINGER_GAP);
/** 左右の手の間隔 */
const HANDS_GAP = 22;
const SVG_H = 56;

/** 出す手の数から viewBox の幅を出す */
function svgWidth(handCount: number): number {
  return HAND_W * handCount + HANDS_GAP * (handCount - 1);
}
/** 指の下端をそろえる位置 */
const BASE_Y = 42;

interface Props {
  /** 手ごとのミス。空配列ならミス無し(すべて灰色で表示する) */
  handMisses: HandMisses[];
  /**
   * 図に出す手(visibleHands が決める)。左手 → 右手の順。
   * 【省略可にしないこと】この図は画面の 2 か所に置かれているので(index.css の display で出し分け)、
   * 既定値を持たせると片方だけ直す事故を型で止められない
   */
  hands: Hand[];
}

/** 片手ぶんの指を描く */
function HandFingers({ hand, x0, misses }: { hand: Hand; x0: number; misses: FingerMiss[] }) {
  const expected = new Set<FingerNumber>(misses.map((m) => m.expectedFinger));
  const actual = new Set<FingerNumber>(misses.map((m) => m.actualFinger));

  return (
    <g>
      {FINGER_SHAPES.map((shape, i) => {
        const finger = (i + 1) as FingerNumber;
        // 右手は親指(1)が左端、左手は親指が右端に来るようにする
        const slot = hand === "R" ? i : FINGER_SHAPES.length - 1 - i;
        const x = x0 + slot * (FINGER_W + FINGER_GAP);
        const bottom = BASE_Y + shape.dropY;
        const top = bottom - shape.length;
        const isActual = actual.has(finger);
        const isExpected = expected.has(finger);
        return (
          <g key={finger}>
            <rect
              x={x}
              y={top}
              width={FINGER_W}
              height={shape.length}
              rx={FINGER_W / 2}
              fill={isActual ? ACTUAL_COLOR : PLAIN_COLOR}
              stroke={isExpected ? EXPECTED_COLOR : "none"}
              strokeWidth={isExpected ? 2.5 : 0}
            />
            <text
              x={x + FINGER_W / 2}
              y={bottom - 6}
              textAnchor="middle"
              fontSize="10"
              fill="#fff"
              fontWeight="bold"
            >
              {finger}
            </text>
          </g>
        );
      })}
      <text
        x={x0 + HAND_W / 2 - FINGER_GAP / 2}
        y={SVG_H - 2}
        textAnchor="middle"
        fontSize="11"
        fill="#aaa"
      >
        {hand === "L" ? "左手" : "右手"}
      </text>
    </g>
  );
}

/** キャプション 1 行(どの音で、どの指のはずが、どの指だったか) */
function missLine(m: FingerMiss): string {
  return `${noteName(m.midi)}: 正解 ${m.expectedFinger} / 実際 ${m.actualFinger}`;
}

export function FingerMissView({ handMisses, hands }: Props) {
  const find = (hand: Hand) => handMisses.find((h) => h.hand === hand)?.misses ?? [];
  const svgW = svgWidth(hands.length);
  // 出していない手のミスを文字だけ出すと、どの指のことか分からないので除く
  const lines = handMisses
    .filter((h) => hands.includes(h.hand))
    .flatMap((h) => h.misses.map(missLine));
  const shown = lines.slice(0, MAX_CAPTION_LINES);
  const rest = lines.length - shown.length;

  return (
    // 片手のときは縦横比が変わる(192:56 → 85:56)ので、CSS 側に知らせる。
    // 【重要】CSS 変数をインラインの style で渡してはいけない。@types/react に
    // 索引シグネチャが無く、tsc が TS2353 で落ちる。クラスで出し分ける(index.css)
    <div className={hands.length === 1 ? "finger-strip finger-strip-one-hand" : "finger-strip"}>
      {/* width / height は書かない。viewBox だけにして、箱の幅に合わせて拡大させる(index.css)。
          【重要】CSS で max-height や固定 height を付けてはいけない。
          preserveAspectRatio の既定(meet)が効いて図が中央に小さく描かれ、
          SVG の内側に余白ができるだけで図は大きくならない。高さは max-width で制御する */}
      <svg
        className="finger-strip-svg"
        viewBox={`0 0 ${svgW} ${SVG_H}`}
        role="img"
        aria-label="指の表示"
      >
        {hands.map((hand, i) => (
          <HandFingers
            key={hand}
            hand={hand}
            x0={i * (HAND_W + HANDS_GAP)}
            misses={find(hand)}
          />
        ))}
      </svg>
      <div className="finger-strip-caption">
        {lines.length === 0 ? (
          <div style={{ color: "#8bc34a" }}>運指ミスなし</div>
        ) : (
          <>
            {shown.map((line) => (
              <div key={line} style={{ color: "#ff7043" }}>
                {line}
              </div>
            ))}
            {rest > 0 && <div style={{ color: "#ff7043" }}>他 {rest} 件</div>}
          </>
        )}
        <div style={{ color: "#888" }}>
          <span style={{ color: EXPECTED_COLOR }}>緑枠</span>=正解 /{" "}
          <span style={{ color: ACTUAL_COLOR }}>赤</span>=実際
        </div>
      </div>
    </div>
  );
}
