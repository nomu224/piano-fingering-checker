// 判定精度の測定に使うパターン(P20)の回帰テスト
//
// これらは tools/gen-accuracy-patterns.py が作る実験の「刺激」そのもの。
// 実験の当日に「打鍵が足りない」「運指が抜けている」ことに気づいても手遅れなので、
// 生成し直すたびに機械で確かめる。
//
// 【打鍵数の根拠】混同行列(指定した指 × 推定された指)を作るため、
// 1 条件あたり 4 人合計で 120 打鍵以上ほしい。1 人 30 打鍵 × 4 人 = 120。
import { describe, expect, it } from "vitest";
import { convertMusicXml } from "../../src/songs/musicxml";
import type { Song } from "../../src/core/types";

/** 最低限ほしい打鍵数(1 人 1 試行あたり) */
const MIN_NOTES = 30;

const PATTERNS = [
  { file: "acc-a-single", label: "A 単音" },
  { file: "acc-b-chord", label: "B 和音" },
  { file: "acc-c-thumbunder", label: "C 指くぐり" },
];

async function load(file: string): Promise<Song> {
  const fs = await import("node:fs");
  const xml = fs.readFileSync(`gakufu/${file}.musicxml`, "utf-8");
  const { song } = convertMusicXml(xml, { id: file, title: file, difficulty: 1 });
  return song;
}

describe("判定精度の測定パターン(gakufu/acc-*.musicxml)", () => {
  for (const { file, label } of PATTERNS) {
    describe(label, () => {
      it(`打鍵が ${MIN_NOTES} 以上ある`, async () => {
        const song = await load(file);
        const notes = song.events.flatMap((e) => e.notes);
        expect(notes.length).toBeGreaterThanOrEqual(MIN_NOTES);
      });

      it("すべての音に運指が付いている(付いていないと判定がスキップされる)", async () => {
        const song = await load(file);
        const notes = song.events.flatMap((e) => e.notes);
        expect(notes.every((n) => n.finger !== null)).toBe(true);
      });

      it("すべて右手(主指標が右手のため)", async () => {
        const song = await load(file);
        const notes = song.events.flatMap((e) => e.notes);
        expect(notes.every((n) => n.hand === "R")).toBe(true);
      });

      it("運指は 1〜5 の範囲", async () => {
        const song = await load(file);
        const notes = song.events.flatMap((e) => e.notes);
        for (const n of notes) {
          expect(n.finger).toBeGreaterThanOrEqual(1);
          expect(n.finger).toBeLessThanOrEqual(5);
        }
      });

      it("白鍵のハ長調の範囲(ド5〜ド6)に収まっている", async () => {
        // 条件を増やさないため。黒鍵が混ざると「指が届かない」別の要因が入る
        const song = await load(file);
        const notes = song.events.flatMap((e) => e.notes);
        const white = [72, 74, 76, 77, 79, 81, 83, 84];
        expect(notes.every((n) => white.includes(n.midi))).toBe(true);
      });

      it("和音の中で同じ指を 2 回使っていない(物理的に弾けない)", async () => {
        const song = await load(file);
        for (const ev of song.events) {
          const fingers = ev.notes.map((n) => n.finger);
          expect(new Set(fingers).size).toBe(fingers.length);
        }
      });

      it("和音の中で、音が高いほど指番号が大きい(右手で交差しない)", async () => {
        // 単音の連なりには適用しない(手の移動で普通に起きるため)
        const song = await load(file);
        for (const ev of song.events) {
          if (ev.notes.length < 2) continue;
          const sorted = [...ev.notes].sort((a, b) => a.midi - b.midi);
          const fingers = sorted.map((n) => n.finger as number);
          for (let i = 1; i < fingers.length; i++) {
            expect(fingers[i]).toBeGreaterThan(fingers[i - 1]);
          }
        }
      });
    });
  }

  it("3 条件とも、指 1〜5 がすべて 1 回以上出てくる(混同行列の行が空にならない)", async () => {
    for (const { file } of PATTERNS) {
      const song = await load(file);
      const used = new Set(song.events.flatMap((e) => e.notes).map((n) => n.finger));
      expect([...used].sort()).toEqual([1, 2, 3, 4, 5]);
    }
  });
});
