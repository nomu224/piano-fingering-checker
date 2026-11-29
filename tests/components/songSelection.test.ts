// 選んでいる曲の決め方(仕様書 F-13)のユニットテスト
import { describe, expect, it } from "vitest";
import { resolveSelectedSong } from "../../src/components/songSelection";
import type { Song } from "../../src/core/types";

const song = (id: string): Song => ({
  id,
  title: id,
  difficulty: 1,
  events: [{ index: 0, measure: 1, posInMeasure: 1, notes: [{ midi: 60, finger: 1, hand: "R" }] }],
});

const songs = [song("doremi"), song("kakkou"), song("london")];

describe("resolveSelectedSong", () => {
  it("選んだ ID の曲を返す", () => {
    expect(resolveSelectedSong(songs, "kakkou").id).toBe("kakkou");
  });

  it("**同じ ID なら同じオブジェクトを返す**(参照が変わると練習の進行が消えるため)", () => {
    expect(resolveSelectedSong(songs, "kakkou")).toBe(songs[1]);
    // 2 回呼んでも同じ参照
    expect(resolveSelectedSong(songs, "kakkou")).toBe(resolveSelectedSong(songs, "kakkou"));
  });

  it("ID が未設定(初回)なら先頭の曲", () => {
    expect(resolveSelectedSong(songs, null)).toBe(songs[0]);
  });

  it("ID が一覧に無い(曲を削除した)なら先頭の曲", () => {
    expect(resolveSelectedSong(songs, "deleted-song")).toBe(songs[0]);
  });

  it("一覧が 1 曲でも動く", () => {
    const one = [song("only")];
    expect(resolveSelectedSong(one, "only")).toBe(one[0]);
    expect(resolveSelectedSong(one, "missing")).toBe(one[0]);
  });
});
