// 判定精度の測定に使うパターンの回帰テスト
//
// これらは tools/gen-accuracy-patterns.py が作る実験の「刺激」そのもの。
// 実験の当日に「打鍵が足りない」「運指が抜けている」ことに気づいても手遅れなので、
// 生成し直すたびに機械で確かめる。
//
// 【2026-12-14 に設計変更】指導教員との相談で、アプリあり/なしの比較をやめ、
// 研究全体が「アプリは指づかいを正しく当てられるか」の検証になった(仕様書 8.3)。
//   旧: A 単音 / B 和音 / C 指くぐり × わざと違う指(ng)版
//   新: 調査 1(指 1〜5)/ 調査 2(音階)+ B 和音(予備)
// A・C と ng 版のファイルは当時の記録として gakufu/ に残っているが、曲一覧には入れないので
// ここでも検べない(検べると、もう使わないものを直す羽目になる)。
import { describe, expect, it } from "vitest";
import { convertMusicXml } from "../../src/songs/musicxml";
import type { Song } from "../../src/core/types";

/** 調査 1 で使う音(中央ド C4 から 1 オクターブ上のド C5 まで。白鍵のみ) */
const OCTAVE = [60, 62, 64, 65, 67, 69, 71, 72];

const PATTERNS = [
  { file: "acc-fingers", label: "調査 1 指 1〜5", notes: 40, beats: 5 },
  { file: "acc-scale", label: "調査 2 音階", notes: 15, beats: 4 },
  { file: "acc-b-chord", label: "B 和音(予備)", notes: 33, beats: 4 },
];

async function xmlOf(file: string): Promise<string> {
  const fs = await import("node:fs");
  return fs.readFileSync(`gakufu/${file}.musicxml`, "utf-8");
}

async function load(file: string): Promise<Song> {
  const { song } = convertMusicXml(await xmlOf(file), {
    id: file,
    title: file,
    difficulty: 1,
  });
  return song;
}

describe("判定精度の測定パターン(gakufu/acc-*.musicxml)", () => {
  for (const { file, label, notes, beats } of PATTERNS) {
    describe(label, () => {
      it(`打鍵がちょうど ${notes} ある(手順書の数字と合わせるため)`, async () => {
        const song = await load(file);
        const count = song.events.reduce((s, e) => s + e.notes.length, 0);
        expect(count).toBe(notes);
      });

      it("すべての音に運指が付いている(付いていないと判定がスキップされる)", async () => {
        const song = await load(file);
        const missing = song.events.flatMap((e) => e.notes).filter((n) => n.finger === null);
        expect(missing).toEqual([]);
      });

      it("すべて右手(主指標が右手のため)", async () => {
        const song = await load(file);
        const hands = new Set(song.events.flatMap((e) => e.notes).map((n) => n.hand));
        expect([...hands]).toEqual(["R"]);
      });

      it("運指は 1〜5 の範囲", async () => {
        const song = await load(file);
        for (const n of song.events.flatMap((e) => e.notes)) {
          expect(n.finger).toBeGreaterThanOrEqual(1);
          expect(n.finger).toBeLessThanOrEqual(5);
        }
      });

      // 【拍子はテストでしか守れない】convertMusicXml は <time> を読まないので、
      // 拍子が違っていても変換結果は同じで、他のテストは全部通ってしまう。
      // 拍子は画面(OSMD)と印刷する紙にだけ効く。だから生成 XML を直接見る。
      it(`拍子が ${beats}/4 で書かれている(画面と紙の見え方)`, async () => {
        const xml = await xmlOf(file);
        expect(xml).toContain(`<beats>${beats}</beats>`);
        expect(xml).toContain("<beat-type>4</beat-type>");
      });

      it("和音の中で同じ指を 2 回使っていない(物理的に弾けない)", async () => {
        const song = await load(file);
        for (const e of song.events) {
          if (e.notes.length < 2) continue;
          const fingers = e.notes.map((n) => n.finger);
          expect(new Set(fingers).size).toBe(fingers.length);
        }
      });

      it("和音の中で、音が高いほど指番号が大きい(右手で交差しない)", async () => {
        const song = await load(file);
        for (const e of song.events) {
          if (e.notes.length < 2) continue;
          const byPitch = [...e.notes].sort((a, b) => a.midi - b.midi);
          const fingers = byPitch.map((n) => n.finger as number);
          expect(fingers).toEqual([...fingers].sort((a, b) => a - b));
        }
      });
    });
  }
});

// ---- 調査 1 の形(混同行列が作れるか) ----
//
// 混同行列は「指示した指 × アプリが推定した指」の 5×5。行が空だと作れないので、
// 各指が同じ回数ずつ出てくることを確かめる。
describe("調査 1 の形", () => {
  it("中央ド(C4)から 1 オクターブ上のド(C5)の白鍵 8 音だけを使う", async () => {
    const song = await load("acc-fingers");
    const midis = song.events.flatMap((e) => e.notes).map((n) => n.midi);
    expect([...new Set(midis)].sort((a, b) => a - b)).toEqual(OCTAVE);
  });

  it("8 小節あり、1 小節 = 1 つの音 × 5 本の指になっている", async () => {
    const song = await load("acc-fingers");
    const byMeasure = new Map<number, typeof song.events>();
    for (const e of song.events) {
      // measureIndex は古いデータだと無い(省略可)ので、まず付いていることを確かめる。
      // 楽譜表示(F-11)の現在位置はこの値で決まるため、抜けると位置が出ない
      expect(e.measureIndex, "measureIndex が付いていない").toBeTypeOf("number");
      const key = e.measureIndex as number;
      const list = byMeasure.get(key) ?? [];
      list.push(e);
      byMeasure.set(key, list);
    }
    expect([...byMeasure.keys()].sort((a, b) => a - b)).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
    for (const [measureIndex, events] of byMeasure) {
      const notes = events.flatMap((e) => e.notes);
      expect(notes).toHaveLength(5);
      // 1 小節のなかは全部同じ音
      expect(new Set(notes.map((n) => n.midi)).size).toBe(1);
      // 指は 1 → 2 → 3 → 4 → 5 の順
      expect(notes.map((n) => n.finger)).toEqual([1, 2, 3, 4, 5]);
      // 小節の並びが OCTAVE の順(ド レ ミ ファ ソ ラ シ ド)
      expect(notes[0].midi).toBe(OCTAVE[measureIndex]);
    }
  });

  it("指 1〜5 がそれぞれ 8 回ずつ出る(混同行列の行が偏らない)", async () => {
    const song = await load("acc-fingers");
    const counts = new Map<number, number>();
    for (const n of song.events.flatMap((e) => e.notes)) {
      counts.set(n.finger as number, (counts.get(n.finger as number) ?? 0) + 1);
    }
    expect([...counts.entries()].sort((a, b) => a[0] - b[0])).toEqual([
      [1, 8],
      [2, 8],
      [3, 8],
      [4, 8],
      [5, 8],
    ]);
  });

  // 【分析上いちばん危ないところ】1 小節のなかは全部同じ音なので、
  // 押した回数がずれても音の不一致として現れない。ずれると以降の期待運指ラベルが
  // 1 つずつずれ、指の推定が正しくても隣接指の取り違えとして記録される。
  // それを前提にした分析手順を手順書に書いてあるので、前提が崩れていないか確かめる。
  it("単音だけでできている(和音が混ざると回数ずれの検出条件が変わる)", async () => {
    const song = await load("acc-fingers");
    for (const e of song.events) expect(e.notes).toHaveLength(1);
    // イベント数 = 打鍵数。手順書の当日チェック「40 打鍵」はこれが前提
    expect(song.events).toHaveLength(40);
  });
});

// ---- 調査 2 の形(標準の音階運指か) ----
describe("調査 2 の形", () => {
  it("ハ長調の音階を上行して下行する(C4 → C5 → C4)", async () => {
    const song = await load("acc-scale");
    const midis = song.events.flatMap((e) => e.notes).map((n) => n.midi);
    expect(midis).toEqual([...OCTAVE, ...[...OCTAVE].reverse().slice(1)]);
  });

  it("運指が標準(上行 1-2-3-1-2-3-4-5 / 下行 4-3-2-1-3-2-1)", async () => {
    const song = await load("acc-scale");
    const fingers = song.events.flatMap((e) => e.notes).map((n) => n.finger);
    expect(fingers).toEqual([1, 2, 3, 1, 2, 3, 4, 5, 4, 3, 2, 1, 3, 2, 1]);
  });

  it("親指のくぐりと指またぎが 1 回ずつ入る(指くぐりの精度もここで測る)", async () => {
    const song = await load("acc-scale");
    const notes = song.events.flatMap((e) => e.notes);
    // くぐり: 上がっているのに指番号が下がる(ミ 3 → ファ 1)
    const under = notes.filter(
      (n, i) => i > 0 && n.midi > notes[i - 1].midi && (n.finger as number) < (notes[i - 1].finger as number),
    );
    // またぎ: 下がっているのに指番号が上がる(ファ 1 → ミ 3)
    const over = notes.filter(
      (n, i) => i > 0 && n.midi < notes[i - 1].midi && (n.finger as number) > (notes[i - 1].finger as number),
    );
    expect(under).toHaveLength(1);
    expect(over).toHaveLength(1);
  });
});
