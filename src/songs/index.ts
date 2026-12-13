// 収録楽曲のレジストリ
// 楽曲 JSON(仕様書 8.1 スキーマ)をここで束ねて型を付ける。
//
// 曲は 2 種類ある:
// - 内蔵曲: このファイルに書かれた JSON(変換スクリプトで作ってリポジトリに入れたもの)
// - 追加曲: アプリから読み込んでブラウザに保存したもの(F-09。userSongs.ts が管理)

import type { Song } from "../core/types";
import accASingleJson from "./acc-a-single.json";
import accBChordJson from "./acc-b-chord.json";
import accCThumbUnderJson from "./acc-c-thumbunder.json";
import augustinJson from "./augustin.json";
import doremiJson from "./doremi.json";
import kakkouJson from "./kakkou.json";
import londonBridgeJson from "./london-bridge.json";
import longLongAgoJson from "./long-long-ago.json";
import { cleanUpOrphanMusicXml } from "./musicXmlStore";
import { loadUserSongs } from "./userSongs";

// JSON import は hand が string 型に推論されるため、Song 型へキャストする。
// スキーマの正しさは変換スクリプトと手書きデータのレビューで担保する。
export const doremi = doremiJson as unknown as Song;
export const kakkou = kakkouJson as unknown as Song;
export const londonBridge = londonBridgeJson as unknown as Song;
// ロング ロング アゴー(ベイリー)。教本の写真から右手だけを書き起こしたもの。
// 左手の伴奏は教本の編曲なので入れない(公開リポジトリに置けないため)
export const longLongAgo = longLongAgoJson as unknown as Song;
// かわいいオーガスティン(ドイツの曲)。教本の写真から右手だけを書き起こしたもの。
// 左手の伴奏は教本の編曲なので入れない(ロング ロング アゴーと同じ理由)
export const augustin = augustinJson as unknown as Song;

// 評価実験用の測定パターン(仕様書 8.3 (b) / F-13)。曲ではなく運指判定の精度を測る打鍵の並び。
// わざと違う指を指示する ng 版は内蔵しない(紙に印刷して参加者に見せるもの。
// アプリに入れると指示どおり弾いたのに「運指ミス 0」になり検出率が測れなくなる)
export const accASingle = accASingleJson as unknown as Song;
export const accBChord = accBChordJson as unknown as Song;
export const accCThumbUnder = accCThumbUnderJson as unknown as Song;

/**
 * 内蔵曲(リポジトリに含まれる曲)。
 *
 * 【重要】**末尾に足すこと**。先頭に入れると既定で選ばれる曲が変わる
 * (songSelection.ts は該当 ID が無いとき songs[0] に戻すため)。
 * 曲を増やすときは musicXmlStore.ts の builtinMusicXml にも足すこと(楽譜表示 F-11)。
 * 揃っているかは tests/songs/builtinSongs.test.ts が確かめている。
 */
export const builtinSongs: Song[] = [
  doremi,
  kakkou,
  londonBridge,
  longLongAgo,
  augustin,
  accASingle,
  accBChord,
  accCThumbUnder,
];

/**
 * 内蔵曲 + 追加曲をまとめて返す(楽曲選択 F-04 / F-09)。
 *
 * 【注意】呼び出すたびに新しい配列と、追加曲は新しいオブジェクトになる。
 * 練習画面は選択中の曲を参照で比較して判定エンジンを作り直すため、
 * **毎回の再描画で呼ばず、追加・削除のタイミングだけで呼ぶこと**
 * (毎回呼ぶと判定エンジンが作り直されて練習の進行が消える)。
 */
export function getAllSongs(): Song[] {
  const songs = [...builtinSongs, ...loadUserSongs()];
  // 消し残した楽譜(F-11)があれば掃除する(容量を食い続けないように)
  cleanUpOrphanMusicXml(songs.map((s) => s.id));
  return songs;
}
