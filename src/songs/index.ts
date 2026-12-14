// 収録楽曲のレジストリ
// 楽曲 JSON(仕様書 8.1 スキーマ)をここで束ねて型を付ける。
//
// 曲は 2 種類ある:
// - 内蔵曲: このファイルに書かれた JSON(変換スクリプトで作ってリポジトリに入れたもの)
// - 追加曲: アプリから読み込んでブラウザに保存したもの(F-09。userSongs.ts が管理)

import type { Song } from "../core/types";
import accBChordJson from "./acc-b-chord.json";
import accFingersJson from "./acc-fingers.json";
import accScaleJson from "./acc-scale.json";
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
//
// 調査 1: 中央ド(C4)から 1 オクターブ上のド(C5)の白鍵 8 音を、各音につき指 1〜5 で
// 1 回ずつ押す(40 打鍵)。どの指をどの指と取り違えるか(混同行列)を見る。
// 【分析上の注意】1 小節のなかは全部同じ音なので、**押した回数がずれても音の不一致として
// 現れない**。ずれると以降の期待運指ラベルが 1 つずつずれ、指の推定が正しくても
// 隣接指の取り違えとして記録される。音ミス 0 かつ 40 打鍵かつ最後まで到達した試行だけを使うこと
export const accFingers = accFingersJson as unknown as Song;
// 調査 2: ハ長調の音階(C4〜C5)の上行 + 下行(15 打鍵)。テンポを変えて複数回弾き、
// 速さと精度の関係を見る。テンポはアプリでは示さない(外部のメトロノームを使う)
export const accScale = accScaleJson as unknown as Song;
// B 和音: 予備。調査 1・2 と調査 3 の課題曲はすべて単音なので、
// 和音の精度を測る場面が他に無い。時間に余裕があるときだけ使う
export const accBChord = accBChordJson as unknown as Song;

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
  accFingers,
  accScale,
  accBChord,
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
