# P21 計画: 評価実験で使う曲を内蔵曲にする

## 目的

評価実験で使う楽譜を、**アプリに最初から入った状態**にする。

今は精度調査の 3 パターンを、実験のたびにアプリの「楽譜を追加(MusicXML)」から
読み込む運用になっている([docs/accuracy-measurement.md:94](../accuracy-measurement.md))。
しかも「**古い acc-\* を削除してから**読み込む」という注意つき。

これは本番当日に事故りやすい。読み込み忘れ・古い版が残る・タブレットを替えたら消えている、
のどれが起きても実験が止まる。内蔵曲にすれば、サイトを開いた時点で必ずそこにある。

あわせて、課題曲の候補として書き起こした「かわいいオーガスティン」も内蔵曲にする
(開発者要望。2026-12-13 に写真から書き起こし、開発者が音と指番号を確認済み)。

## 仕様書の該当章

- **8.3 初期収録曲** ← ここを先に直す(内蔵曲の一覧が変わるため)
- 8.1 楽曲データ形式 / 8.2 変換スクリプト(変更なし。既存の仕組みに乗せるだけ)
- F-04 楽曲選択 / F-09 楽譜ファイルの追加 / F-11 楽譜表示(変更なし)

## 追加する 4 曲

| 曲 ID | 曲名 | 元ファイル | 音数 | 用途 |
|---|---|---|---|---|
| `augustin` | かわいいオーガスティン | `gakufu/augustin.musicxml` | 48 | 課題曲の候補(実験 2) |
| `acc-a-single` | A-単音 | `gakufu/acc-a-single.musicxml` | 33 | 精度調査(実験 1) |
| `acc-b-chord` | B-和音 | `gakufu/acc-b-chord.musicxml` | 33 | 精度調査(実験 1) |
| `acc-c-thumbunder` | C-指くぐり | `gakufu/acc-c-thumbunder.musicxml` | 30 | 精度調査(実験 1) |

曲名は MusicXML の `<work-title>` をそのまま使う(手順書の表記と一致させるため)。

**`gakufu/print-only/` の ng 版は入れない。** あれは紙に印刷して参加者に見せるためのもので、
アプリは ok 版の譜面で判定する(ng 版をアプリに入れると、指示どおり弾いたのに
「運指ミス 0」になってしまい、検出率が測れない)。

## 対象ファイル

### 先に直す

1. `piano-fingering-app-spec.md` — 8.3 初期収録曲を書き換え + 変更履歴に 1 行

### 生成する

2. `src/songs/augustin.json`
3. `src/songs/acc-a-single.json`
4. `src/songs/acc-b-chord.json`
5. `src/songs/acc-c-thumbunder.json`

`tools/musicxml2json.mjs` で生成する(仕様書 8.2 の変換スクリプト)。手書きしない。

### 直す

6. `src/songs/index.ts` — 4 曲を import して `builtinSongs` に足す
7. `src/songs/musicXmlStore.ts` — 4 曲の `?raw` を import して `builtinMusicXml` に足す
8. `tests/songs/musicXmlStore.test.ts` — **新しい `?raw` import 4 本すべてに `vi.mock` を足す**
9. `docs/accuracy-measurement.md` — 準備手順から「楽譜を追加で読み込む」を消す
10. `CLAUDE.md` — 進捗ログに 1 行

## 手順

1. 仕様書 8.3 を直して commit
2. 変換スクリプトで JSON を 4 本生成し、音数・手・指番号を検算して commit
3. `index.ts` と `musicXmlStore.ts` の **両方** に登録(片方だけだと曲は出るのに楽譜が出ない。
   `musicXmlStore.ts:45` のコメントがそう警告している)
4. テストの `vi.mock` を足す → `npm run test` を通す
5. `npx tsc --noEmit` と `npm run build` を通す
6. 開発サーバで曲一覧に 8 曲出ること・各曲で楽譜が表示されることを確認
7. 手順書を直して commit
8. 進捗ログに追記して commit

## 気をつけること(先に潰す)

### ① テストの `vi.mock` を忘れると落ちる

`tests/songs/musicXmlStore.test.ts` は内蔵曲の `?raw` import を 1 本ずつ `vi.mock` している。
import を足したのに mock を足さないと、vitest が `.musicxml` を解釈できずテストが落ちる。
**4 本すべて足す。**

### ② 既にタブレットに読み込んである追加曲と二重になる

追加曲の ID は `user-<時刻>` なので内蔵曲と衝突はしない([userSongs.ts:122](../../src/songs/userSongs.ts))。
ただし**曲名は衝突する**ので、既に読み込み済みの端末では
「A-単音」と「A-単音 (2)」が並ぶ([userSongs.ts:133](../../src/songs/userSongs.ts) の `makeUniqueTitle`)。

→ 手順書の準備チェックに「**曲一覧に `(2)` が付いた曲があったら削除する**」を残す
(「読み込む」手順は消すが、「掃除する」手順は残す)。

### ③ 曲一覧が 4 曲 → 8 曲になる

実験中に選び間違える余地が増える。曲名は手順書の表記と完全に一致させ、
手順書の読み上げ台本でも曲名をそのまま言うようにする。

### ④ 判定ログに残る曲 ID が変わる

今まで追加曲として読み込んでいたなら `user-<時刻>`、内蔵曲にすると `acc-a-single`。
集計スクリプト([src/analysis/logStats.ts](../../src/analysis/logStats.ts))が曲 ID で
何か判定していないか確認する。していないなら影響なし。

### ⑤ 著作権

- オーガスティンの**旋律**はドイツの古い曲で問題ない。**左手の伴奏は入れない**
  (教本の 1990 年の編曲なので公開リポジトリに置けない)。右手だけなのはそのため
- **指番号は、卒論では「自分で決めた」と書けるようにしておく**
  (印刷譜の指番号は編集者のもの。[experiment-song-criteria.md](../experiment-song-criteria.md) の 5 項)
- 精度調査の 3 つは自作なので問題なし

## 完了条件

- [ ] 仕様書 8.3 が新しい内蔵曲一覧になっている
- [ ] `npm run test` が全部通る(現在 341 件 + 追加ぶん)
- [ ] `npx tsc --noEmit` が無警告
- [ ] `npm run build` が通る
- [ ] 曲一覧に 8 曲出る
- [ ] 新しい 4 曲すべてで**楽譜が表示される**(F-11)
- [ ] 新しい 4 曲すべてで**全音に指番号が付いている**(付いていない音は運指判定されないため)
- [ ] 手順書から「楽譜を追加で読み込む」が消え、「`(2)` が付いた曲を削除する」が残っている
- [ ] 進捗ログに 1 行追記されている

## やらないこと

- ng 版(`gakufu/print-only/`)をアプリに入れること
- オーガスティンの左手を足すこと
- 曲の削除機能や並び替えなど、曲一覧の作り変え
- 課題曲をオーガスティンに決めること(先生との相談は 2026-12-14。候補として入れるだけ)
