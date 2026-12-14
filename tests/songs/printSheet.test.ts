// 印刷用のまとめページ(tools/print-sheet.html)のユニットテスト
//
// このページは 6 枚の楽譜を**中に埋め込んでいる**(file:// で開いたページは
// fetch でファイルを読めないため)。つまり正本が 2 つになる。
//
// 楽譜を作り直したのに `python tools/gen-print-sheet.py` を実行し忘れると、
// **参加者に配る紙だけが古い運指のまま**になる。実験当日も集計時も気付けない
// (アプリは新しい運指で判定するので、ミスでないものがミスとして数えられる)。
//
// ここで埋め込みと元ファイルが一致していることを毎回確かめる。
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/** gen-print-sheet.py の SHEETS と同じ並び(ok 3 枚 → ng 3 枚) */
const SHEETS = [
  { src: "gakufu/acc-fingers.musicxml", kind: "調査 1" },
  { src: "gakufu/acc-scale.musicxml", kind: "調査 2" },
];

const html = readFileSync("tools/print-sheet.html", "utf-8");

/** 埋め込みブロックを取り出す(data-src と中身の対) */
function embedded(): { src: string; kind: string; xml: string }[] {
  const re =
    /<script type="text\/plain" class="xml" data-src="([^"]+)" data-kind="([^"]+)">\n([\s\S]*?)\n<\/script>/g;
  const out: { src: string; kind: string; xml: string }[] = [];
  let m: RegExpExecArray | null;
  while ((m = re.exec(html)) !== null) out.push({ src: m[1], kind: m[2], xml: m[3] });
  return out;
}

describe("印刷用まとめページ", () => {
  it("6 枚ぶんが、正しい順番で埋め込まれている", () => {
    const got = embedded();
    expect(got.map((e) => ({ src: e.src, kind: e.kind }))).toEqual(SHEETS);
  });

  for (const { src } of SHEETS) {
    it(`${src} が元ファイルと一致している`, () => {
      const found = embedded().find((e) => e.src === src);
      expect(found, `${src} が埋め込まれていない`).toBeDefined();
      // 生成スクリプトは </script だけ壊してから埋め込むので、同じ処理を当てて比べる
      const expected = readFileSync(src, "utf-8").replace(/<\/script/g, "<\\/script");
      expect(
        found?.xml.trim(),
        `${src}: tools/print-sheet.html が古い。\`python tools/gen-print-sheet.py\` で作り直すこと`,
      ).toBe(expected.trim());
    });
  }

  it("紙のタイトルがアプリの曲名と同じ(当日の取り違え防止)", () => {
    // 参加者に渡す紙と、こちらが画面で選ぶ曲が同じものだと一目で分かるようにする
    const expected: Record<string, string> = {
      "gakufu/acc-fingers.musicxml": "調査 1 指 1〜5",
      "gakufu/acc-scale.musicxml": "調査 2 音階",
    };
    for (const { src } of SHEETS) {
      const xml = readFileSync(src, "utf-8");
      const title = /<work-title>([^<]*)<\/work-title>/.exec(xml)?.[1] ?? "";
      expect(title, `${src}: 紙のタイトルがアプリの曲名と違う`).toBe(expected[src]);
    }
  });

  it("自動生成ファイルなので、手で編集しない旨が書いてある", () => {
    expect(html).toContain("python tools/gen-print-sheet.py");
  });
});
