// キャリブレーション計算(仕様書 F-03)
//
// 「MIDI ノート番号 ⇔ カメラ映像内の鍵盤の x 座標」の対応表を作るための計算部。
// ウィザードの UI は components/CalibrationDebug.tsx が担い、ここは純 TypeScript の計算のみ
// (ブラウザ API 非依存・ユニットテスト対象)。
//
// 前提: 鏡で鍵盤を写す構成では、カメラは鍵盤をほぼ真上から見る角度になる。
// この配置では画面の上下(y)が「押しているか」ではなく「鍵盤のどこまで奥に指を置いたか」
// しか表さないため、**y から押した指を推測してはならない**(仕様書 F-03 手順 2)。
// 押す指はウィザードが指定する(人差し指)。

import { absSemitoneWidth, noteToX } from "../core/fingerEstimator";
import type { KeyboardCalibration, LandmarkFrame } from "../core/types";

/** 基準鍵盤 1 つぶんの記録(F-03 手順 2・3) */
export interface ReferencePoint {
  /** 押された鍵盤のノート番号(MIDI から取得) */
  midi: number;
  /** そのとき記録した人差し指の指先の x 座標(正規化) */
  x: number;
}

/** 指先 1 点の座標(正規化) */
export interface FingertipPoint {
  x: number;
  y: number;
}

/** getFingertip が記録できなかった理由 */
export type FingertipFailure = "noHand" | "multipleHands";

/** getFingertip の結果。記録できたときだけ point が入る */
export type FingertipResult =
  | { ok: true; point: FingertipPoint }
  | { ok: false; reason: FingertipFailure };

/** 人差し指の指先ランドマークの index(MediaPipe Hands) */
const INDEX_FINGERTIP_LANDMARK = 8;

/**
 * 基準鍵盤を押した指先の座標を返す(F-03 手順 2・3・5)。
 *
 * **押した指を推測しない。** ウィザードが「人差し指で押してください」と指示し、
 * ここは人差し指のランドマークをそのまま読むだけにする。
 * 以前は「画像の端にある指先 = 押した指」と推測していたが、鍵盤をほぼ真上から見る配置では
 * 画面の上下が鍵盤の奥行きしか表さず、指の長さの差(中指が長く親指が短い)で
 * 押していない指を拾ってしまい、鍵盤の位置そのものがずれていた(2026-11-30 に実機で発覚)。
 *
 * どちらの手で押してもよい(作るのはノート番号と画像 x の対応表だけで、手の左右は結果に影響しない)。
 * ただし両手が映っているとどちらの人差し指か決められないため、片手だけ映してもらう。
 */
export function getFingertip(frame: LandmarkFrame): FingertipResult {
  if (frame.hands.length === 0) return { ok: false, reason: "noHand" };
  // 2 つ以上(MediaPipe が同じ手を二重検出した場合も含む)は、どちらの人差し指か決められない
  if (frame.hands.length > 1) return { ok: false, reason: "multipleHands" };
  const tip = frame.hands[0].landmarks[INDEX_FINGERTIP_LANDMARK];
  return { ok: true, point: { x: tip.x, y: tip.y } };
}

/**
 * 基準 2 点からキャリブレーション結果を作る(F-03 手順 4)。
 * 低い方・高い方の順不同で渡してよい(内部で並べ替える)。
 * 同一ノートは線形補間が成立しないためエラー。
 */
export function buildCalibration(
  a: ReferencePoint,
  b: ReferencePoint,
): KeyboardCalibration {
  if (a.midi === b.midi) {
    throw new Error("基準の 2 鍵盤が同じです。別の鍵盤でやり直してください");
  }
  const [low, high] = a.midi < b.midi ? [a, b] : [b, a];
  return {
    lowMidi: low.midi,
    lowX: low.x,
    highMidi: high.midi,
    highX: high.x,
  };
}

/**
 * 確認ステップ(F-03 手順 5)のズレ計算。
 * 押された鍵盤の推定 x 座標と、実際の打鍵時の最下指先 x との差を平均半音間隔比で返す。
 * 0.5 を超えたら「おおよそ隣の鍵盤と取り違えるレベル」(閾値は constants.CALIBRATION_MAX_DEVIATION_SEMITONES)。
 */
export function deviationSemitones(
  calibration: KeyboardCalibration,
  midi: number,
  fingertipX: number,
): number {
  return (
    Math.abs(fingertipX - noteToX(calibration, midi)) /
    absSemitoneWidth(calibration)
  );
}
