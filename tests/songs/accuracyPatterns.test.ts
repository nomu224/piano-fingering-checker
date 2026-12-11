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

// ---- わざと違う指(ng)版と、指示運指の表 ----
//
// 【ここが一番危ない】指示運指 JSON の eventIndex は Python の generator が
// 独自に数えた値で、アプリが使う番号は convertMusicXml() が数えた値。
// ずれても何のエラーも出ず、**検出率の分母だけが静かに間違う**。
// なので「JSON の全行がアプリ側の譜面と一致すること」を機械で確かめる。

type NgRow = {
  eventIndex: number;
  midi: number;
  scoreFinger: number;
  instructedFinger: number;
  changed: boolean;
};

async function ngTable(): Promise<Record<string, NgRow[]>> {
  const fs = await import("node:fs");
  return JSON.parse(fs.readFileSync("gakufu/print-only/acc-ng-fingering.json", "utf-8"));
}

describe("わざと違う指(ng)版", () => {
  it("ng の楽譜が 2 本以上ある(試奏で弾けない条件を 1 つ見送っても成立する)", async () => {
    const fs = await import("node:fs");
    const files = fs
      .readdirSync("gakufu/print-only")
      .filter((f) => f.startsWith("acc-") && f.endsWith("-ng.musicxml"));
    expect(files.length).toBeGreaterThanOrEqual(2);
  });

  it("ng の楽譜はアプリに読み込む gakufu/ の直下に置かれていない(当日の取り違え防止)", async () => {
    const fs = await import("node:fs");
    const stray = fs.readdirSync("gakufu").filter((f) => f.includes("-ng."));
    expect(stray).toEqual([]);
  });

  it("指示運指の表の全行が、ok の楽譜の eventIndex / midi / finger と一致する", async () => {
    // ★ ここがずれると検出率の分母が間違う(しかもエラーは出ない)
    const table = await ngTable();
    for (const [file, rows] of Object.entries(table)) {
      const song = await load(file);
      for (const row of rows) {
        const ev = song.events[row.eventIndex];
        expect(ev, `${file}: eventIndex ${row.eventIndex} が楽譜に無い`).toBeDefined();
        const note = ev.notes.find((n) => n.midi === row.midi);
        expect(
          note,
          `${file}: eventIndex ${row.eventIndex} に midi ${row.midi} が無い`,
        ).toBeDefined();
        expect(note?.finger, `${file}: eventIndex ${row.eventIndex} midi ${row.midi} の指`).toBe(
          row.scoreFinger,
        );
      }
    }
  });

  it("表の行数が ok の楽譜の打鍵数と一致する(音の取りこぼしが無い)", async () => {
    const table = await ngTable();
    for (const [file, rows] of Object.entries(table)) {
      const song = await load(file);
      expect(rows.length).toBe(song.events.flatMap((e) => e.notes).length);
    }
  });

  it("指を変えた音が 3 人で 50 打鍵以上ある(検出率の分母が足りるか)", async () => {
    // 分母 = 指示した指 ≠ 譜面の指 かつ判定できた打鍵。
    // 判定不能で抜ける分があるので、余裕を見て 1 人 17 打鍵(3 人で 51)を下限にする
    const table = await ngTable();
    for (const [file, rows] of Object.entries(table)) {
      const changed = rows.filter((r) => r.changed).length;
      expect(changed * 3, `${file} の分母`).toBeGreaterThanOrEqual(50);
    }
  });

  it("changed の印が scoreFinger と instructedFinger の違いと合っている", async () => {
    const table = await ngTable();
    for (const rows of Object.values(table)) {
      for (const r of rows) {
        expect(r.changed).toBe(r.scoreFinger !== r.instructedFinger);
      }
    }
  });

  it("指示した指も 1〜5 の範囲で、和音の中で重複・交差しない(弾けない運指を渡さない)", async () => {
    const table = await ngTable();
    for (const [file, rows] of Object.entries(table)) {
      const byEvent = new Map<number, NgRow[]>();
      for (const r of rows) {
        expect(r.instructedFinger).toBeGreaterThanOrEqual(1);
        expect(r.instructedFinger).toBeLessThanOrEqual(5);
        byEvent.set(r.eventIndex, [...(byEvent.get(r.eventIndex) ?? []), r]);
      }
      for (const [idx, ev] of byEvent) {
        if (ev.length < 2) continue;
        const sorted = [...ev].sort((a, b) => a.midi - b.midi);
        const fingers = sorted.map((r) => r.instructedFinger);
        expect(new Set(fingers).size, `${file} ${idx}: 和音で同じ指`).toBe(fingers.length);
        expect(fingers, `${file} ${idx}: 和音で指が交差`).toEqual([...fingers].sort());
      }
    }
  });
});
