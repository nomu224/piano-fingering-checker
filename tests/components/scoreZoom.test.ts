import { describe, expect, it } from "vitest";
import {
  BASE_ZOOM,
  LANDSCAPE_MIN_HEIGHT,
  LANDSCAPE_MIN_WIDTH,
  scoreZoom,
} from "../../src/components/scoreZoom";

describe("scoreZoom", () => {
  it("小さい画面では今までどおりの見え方(等倍)にする", () => {
    // BASE_ZOOM を 1 から下げると、スマホ・既存の横持ちの楽譜が今より小さくなる
    expect(BASE_ZOOM).toBe(1);
    expect(scoreZoom(390, 844)).toBe(BASE_ZOOM); // スマホ縦持ち
    expect(scoreZoom(960, 600)).toBe(BASE_ZOOM); // 既存の横持ち確認サイズ
  });

  it("大画面レイアウトの境目は index.css のメディアクエリと同じ値", () => {
    // 片方だけ直すと、レイアウトは小さい画面のままなのに楽譜だけ大きくなる
    expect(LANDSCAPE_MIN_WIDTH).toBe(1200);
    expect(LANDSCAPE_MIN_HEIGHT).toBe(700);
  });

  describe("拡大するのは 1600×1000 以上の横長だけ", () => {
    it("そこまで大きくない横持ちでは上げない(楽譜に使える高さが足りないため)", () => {
      expect(scoreZoom(1200, 700)).toBe(BASE_ZOOM);
      expect(scoreZoom(1599, 1000)).toBe(BASE_ZOOM);
      expect(scoreZoom(1600, 999)).toBe(BASE_ZOOM);
    });

    it("1600×1000 ちょうどから上げる", () => {
      expect(scoreZoom(1600, 1000)).toBeGreaterThan(BASE_ZOOM);
    });

    it("縦長の画面では上げない(レイアウトが小さい画面のままなので)", () => {
      // 幅・高さの条件は満たすが縦長。CSS 側は小さい画面のレイアウトになる
      expect(scoreZoom(1600, 1700)).toBe(BASE_ZOOM);
      expect(scoreZoom(1000, 1000)).toBe(BASE_ZOOM); // 正方形も横長ではない
    });
  });

  it("タブレット横持ち(1920×1200)では一番大きい段階になる", () => {
    expect(scoreZoom(1920, 1200)).toBe(1.4);
  });

  it("段階値なので、少しの変化では戻り値が変わらない(楽譜の読み直しを防ぐ)", () => {
    // Android の URL バー開閉や dvh の揺れを想定した数十 px のぶれ
    const base = scoreZoom(1920, 1200);
    expect(scoreZoom(1920, 1180)).toBe(base);
    expect(scoreZoom(1920, 1080)).toBe(base);
    expect(scoreZoom(1900, 1200)).toBe(base);
  });

  it("戻り値は決められた段階のどれかしか取らない", () => {
    const allowed = new Set([1, 1.4]);
    for (let w = 300; w <= 2600; w += 37) {
      for (let h = 300; h <= 1600; h += 41) {
        expect(allowed.has(scoreZoom(w, h))).toBe(true);
      }
    }
  });
});
