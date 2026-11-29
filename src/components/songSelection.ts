// 選んでいる曲の決め方(仕様書 F-13)
//
// 練習タブと記録のみタブを行き来しても曲が変わらないように、
// 「どの曲を選んだか」は App が ID で持つ。曲の一覧は各画面が持つので、
// ID から一覧の中の曲を引き直すのがこの関数の役目。
//
// 【重要】返り値は必ず songs の要素そのもの(find の戻り値)にすること。
// 中でオブジェクトを作り直すと参照が毎描画で変わり、練習画面の
// 「曲が変わったら判定エンジンを作り直す」判定が毎回成立してしまい、
// 打鍵のたびに練習の進行が消える。

import type { Song } from "../core/types";

/**
 * 保存しておいた曲 ID から、今の一覧の中の曲を決める。
 * ID が無い(初回)・一覧から消えた(曲を削除した)ときは先頭の曲に戻す。
 *
 * ※ songs は空でない前提(内蔵曲が必ずある)。空で呼ぶと undefined が返る
 */
export function resolveSelectedSong(songs: readonly Song[], selectedId: string | null): Song {
  if (selectedId !== null) {
    const found = songs.find((s) => s.id === selectedId);
    if (found) return found;
  }
  return songs[0];
}
