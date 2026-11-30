// キャリブレーション計算(仕様書 F-03)のユニットテスト
import { describe, expect, it } from "vitest";
import {
  buildCalibration,
  deviationSemitones,
  getFingertip,
} from "../../src/vision/calibration";
import type { DetectedHand, Hand, LandmarkFrame } from "../../src/core/types";

/** テスト用の手を作るヘルパー(指先 5 点のみ指定、他はダミー) */
function hand(tips: { x: number; y: number }[], handedness: Hand = "R"): DetectedHand {
  const landmarks = Array.from({ length: 21 }, () => ({ x: 0, y: -1, z: 0 }));
  const tipIndices = [4, 8, 12, 16, 20];
  tips.forEach((tip, i) => {
    landmarks[tipIndices[i]] = { ...tip, z: 0 };
  });
  return { handedness, score: 0.9, landmarks };
}

function frameWith(...hands: DetectedHand[]): LandmarkFrame {
  return { timestampMs: 0, hands };
}

describe("getFingertip(基準記録で読む人差し指)", () => {
  // 押した指を y から推測せず、人差し指(landmark 8)を直接読む(仕様書 F-03 手順 2)。
  // 鍵盤をほぼ真上から見る配置では y が押下を表さないため、推測方式は廃止した。

  it("手が無ければ noHand", () => {
    expect(getFingertip(frameWith())).toEqual({ ok: false, reason: "noHand" });
  });

  it("人差し指(2 番目の指先)を返す。他の指がどこにあっても影響しない", () => {
    const h = hand([
      { x: 0.1, y: 0.05 }, // 親指が画像のいちばん上にあっても
      { x: 0.2, y: 0.9 }, // 人差し指を読む
      { x: 0.3, y: 0.1 },
      { x: 0.4, y: 0.08 },
      { x: 0.5, y: 0.02 },
    ]);
    expect(getFingertip(frameWith(h))).toEqual({ ok: true, point: { x: 0.2, y: 0.9 } });
  });

  it("どちらの手でもよい(左手だけでも読む)", () => {
    const left = hand(
      [
        { x: 0.1, y: 0.5 },
        { x: 0.15, y: 0.4 },
        { x: 0.2, y: 0.5 },
        { x: 0.25, y: 0.5 },
        { x: 0.3, y: 0.5 },
      ],
      "L",
    );
    expect(getFingertip(frameWith(left))).toEqual({ ok: true, point: { x: 0.15, y: 0.4 } });
  });

  it("両手が映っていたら multipleHands(どちらの人差し指か決められない)", () => {
    const left = hand([{ x: 0.1, y: 0.5 }, { x: 0.15, y: 0.4 }], "L");
    const right = hand([{ x: 0.6, y: 0.5 }, { x: 0.65, y: 0.4 }], "R");
    expect(getFingertip(frameWith(left, right))).toEqual({
      ok: false,
      reason: "multipleHands",
    });
  });

  it("同じ手が二重検出された場合も multipleHands(MediaPipe の誤検出)", () => {
    const a = hand([{ x: 0.1, y: 0.5 }, { x: 0.15, y: 0.4 }], "R");
    const b = hand([{ x: 0.6, y: 0.5 }, { x: 0.65, y: 0.4 }], "R");
    expect(getFingertip(frameWith(a, b))).toEqual({ ok: false, reason: "multipleHands" });
  });
});

describe("buildCalibration(基準2点→線形補間)", () => {
  it("低い方・高い方を正しく並べる(順不同で渡して良い)", () => {
    const c = buildCalibration({ midi: 72, x: 0.7 }, { midi: 60, x: 0.1 });
    expect(c).toEqual({ lowMidi: 60, lowX: 0.1, highMidi: 72, highX: 0.7 });
  });

  it("同一ノートはエラー(補間が成立しない)", () => {
    expect(() => buildCalibration({ midi: 60, x: 0.1 }, { midi: 60, x: 0.5 })).toThrow();
  });
});

describe("deviationSemitones(確認ステップのズレ計算)", () => {
  // ド4(60)=0.1, ド5(72)=0.7 → 平均半音間隔 = 0.6 / 12 = 0.05
  const calib = buildCalibration({ midi: 60, x: 0.1 }, { midi: 72, x: 0.7 });
  // レ4(62)の推定位置 = ド4 から白鍵 1 個分右(実鍵盤ジオメトリ)
  const d4x = 0.1 + 0.6 / 7;

  it("推定位置ぴったりならズレ 0", () => {
    expect(deviationSemitones(calib, 62, d4x)).toBeCloseTo(0);
  });

  it("ズレは平均半音間隔比で返る", () => {
    // 実測が推定位置から 0.025 ずれている → 0.025 / 0.05 = 0.5 半音
    expect(deviationSemitones(calib, 62, d4x + 0.025)).toBeCloseTo(0.5);
  });
});
