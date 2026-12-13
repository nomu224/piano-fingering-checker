// 内蔵曲(仕様書 8.3)のユニットテスト
//
// ここで守りたいのは次の 2 つ。どちらも**壊れても画面はそれらしく動いてしまう**ので、
// 人間の目視では気付けない。
//
// A) コミットした JSON が、元の MusicXML を変換した結果と一致していること
//    内蔵曲は正本が 2 つある:
//      - 判定に使う運指   = src/songs/<id>.json(コミットした生成物)
//      - 画面と紙に出る運指 = gakufu/<id>.musicxml(?raw と tools/print-score.html)
//    楽譜を作り直したのに JSON を作り直し忘れると、**参加者が見る紙は新しい運指・
//    アプリの判定は古い運指**になる。評価実験の検出率と誤警報率が静かに全部壊れ、
//    当日も集計時も気付けない。
//    ※ accuracyPatterns.test.ts は gakufu/ をその場で変換して検べているので、
//      コミット済み JSON が古いままでも通ってしまう。だからこのテストが要る。
//
// B) 曲のレジストリ(index.ts)と楽譜のレジストリ(musicXmlStore.ts)が揃っていること
//    片方だけに足すと「曲は増えたのに楽譜だけ出ない」状態になる(F-11)。
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { builtinSongs } from "../../src/songs/index";
import { builtinMusicXml } from "../../src/songs/musicXmlStore";
import { convertMusicXml } from "../../src/songs/musicxml";

/**
 * 内蔵曲と、その元になった MusicXML の対応表。
 *
 * 【ファイル名を曲 ID から決め打ちできない】
 * - ロンドン橋のファイル名は `ロンドン橋.musicxml` で曲 ID と違う
 * - かっこう・ロンドン橋の `<work-title>` は「無題のスコア」で、曲名は変換時に
 *   `--title` で付けた。つまり meta を渡さずに変換すると曲名が一致しない
 * そのため、変換スクリプトに渡したのと同じ meta をここに書き写しておく。
 */
const BUILTIN = [
  { id: "kakkou", xmlFile: "gakufu/kakkou.musicxml", title: "かっこう", difficulty: 1 },
  { id: "london-bridge", xmlFile: "gakufu/ロンドン橋.musicxml", title: "ロンドン橋", difficulty: 1 },
  {
    id: "long-long-ago",
    xmlFile: "gakufu/long-long-ago.musicxml",
    title: "ロング ロング アゴー",
    difficulty: 1,
  },
  {
    id: "augustin",
    xmlFile: "gakufu/augustin.musicxml",
    title: "かわいいオーガスティン",
    difficulty: 1,
  },
  { id: "acc-a-single", xmlFile: "gakufu/acc-a-single.musicxml", title: "A 単音", difficulty: 1 },
  { id: "acc-b-chord", xmlFile: "gakufu/acc-b-chord.musicxml", title: "B 和音", difficulty: 1 },
  {
    id: "acc-c-thumbunder",
    xmlFile: "gakufu/acc-c-thumbunder.musicxml",
    title: "C 指くぐり",
    difficulty: 1,
  },
] as const;

/** doremi は手書きの JSON で元の MusicXML が無い(仕様書 8.3)。上の表にも入れない */
const NO_MUSIC_XML = ["test-doremi"];

describe("内蔵曲の JSON が MusicXML と一致している", () => {
  for (const { id, xmlFile, title, difficulty } of BUILTIN) {
    it(`${title}(${id})`, () => {
      const xml = readFileSync(xmlFile, "utf-8");
      const { song, warnings } = convertMusicXml(xml, { id, title, difficulty });
      // 変換時に警告が出る曲は内蔵曲にしない(運指の無い音は運指判定されないため)
      expect(warnings, `${id}: 変換で警告が出ている`).toEqual([]);

      const committed = JSON.parse(readFileSync(`src/songs/${id}.json`, "utf-8"));
      // events だけでなく丸ごと比べる。曲名だけ変えて JSON を作り直し忘れた場合も捕まえるため
      expect(committed, `${id}: src/songs/${id}.json が古い。変換スクリプトで作り直すこと`).toEqual(
        song,
      );
    });
  }
});

describe("曲のレジストリと楽譜のレジストリが揃っている", () => {
  it("内蔵曲はすべて楽譜を持っている(doremi を除く)", () => {
    const missing = builtinSongs
      .map((s) => s.id)
      .filter((id) => !NO_MUSIC_XML.includes(id) && !(id in builtinMusicXml));
    expect(
      missing,
      `musicXmlStore.ts の builtinMusicXml に足し忘れている(曲は出るが楽譜が出ない): ${missing.join(", ")}`,
    ).toEqual([]);
  });

  it("楽譜だけあって曲が無い、という状態になっていない", () => {
    const songIds = builtinSongs.map((s) => s.id);
    const orphans = Object.keys(builtinMusicXml).filter((id) => !songIds.includes(id));
    expect(orphans, `index.ts の builtinSongs に足し忘れている: ${orphans.join(", ")}`).toEqual([]);
  });

  it("上の対応表が内蔵曲をすべて網羅している(曲を足したらここにも足す)", () => {
    const listed = [...BUILTIN.map((b) => b.id), ...NO_MUSIC_XML].sort();
    expect(builtinSongs.map((s) => s.id).sort()).toEqual(listed);
  });

  it("曲 ID が重複していない", () => {
    const ids = builtinSongs.map((s) => s.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("既定で選ばれる曲はテスト曲のまま(曲を先頭に足していない)", () => {
    expect(builtinSongs[0].id).toBe("test-doremi");
  });
});
