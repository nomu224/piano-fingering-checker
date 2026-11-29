# 評価実験の準備(集計スクリプト・事故防止・書類)実装計画

## 背景・目的

実験の手順書(`docs/experiment-protocol.md`)とアプリを突き合わせて見直したところ、
**このままでは卒論のデータ作成が回らない点**と、**当日に事故が起きる点**が見つかった。
開発者から「やったほうがいいことを全部やってほしい」と依頼を受けたので、4 つまとめて対応する。

| | 何を | なぜ |
|---|------|------|
| A | 判定ログの集計スクリプト | JSON が 10 人 × 10 試行 = **100 個**になる。手作業では集計できない |
| B | タブを切り替えても曲の選択を保つ | 今は先頭の曲に戻るため、**違う曲を弾かせる事故**が起きる |
| C | 手順書の更新 | 試行の区別・保存順・足切り基準などが抜けている |
| D | 同意書・アンケート用紙 | まだ無い。実験当日に必要 |

完了条件:

- 保存した JSON を入れたフォルダを指定すると、**1 枚の CSV** ができる
- CSV に、主指標(**右手の運指ミス率**)・データ品質・**条件と設定のスナップショット**が入る
- **行ごとの自己検算**が通る(合わない行は警告が付く)
- 練習タブと記録のみタブを行き来しても、**選んだ曲が変わらない**(判定ログは今までどおり別々)
- 手順書を読めば、実験当日に迷わず進められる
- 仕様書(F-13・13 章・変更履歴)と README を更新した
- `npm run test` が通る

## 仕様書の該当章

- **F-06**: 判定ログの JSON ダウンロード(卒業論文の精度評価実験で使う)。集計はその延長
- **F-13**: 記録のみモード。**判定ログはタブごとに別**という性質は変えない。
  ただし「**曲の選択はタブ間で共有する**」は見える挙動の変更なので、**F-13 と変更履歴に追記する**
- 7.3 / `src/core/`: **変更しない**(集計は保存済みのログを後から読むだけ)
- 8.2: 変換スクリプトの前例(`tools/` に CLI、ロジックは `src/` に置いて共有)
- 13 章: ディレクトリ構成。**`src/analysis/` と `tools/aggregate-logs.mjs` を追記する**

## やらないこと

- 判定ロジック・運指判定の変更(`src/core/` は触らない)
- アプリ内での集計表示・グラフ(CSV を Excel で見れば足りる)
- 統計検定(10 人では行わない)
- サーバー送信・クラウド保存・自動バックアップ

---

## A. 判定ログの集計スクリプト

### A-1. `src/analysis/logStats.ts`(新規・純 TS・テスト対象)

ブラウザ API もファイル読み書きも持たない。**数え方だけ**を書く。

**【重要・実装の制約】このファイルの相対 import は `import type` だけにすること。**
CLI は Node の型ストリップで `.ts` を直接読む。型だけの import は消えるので動くが、
**値を相対パスで import すると `ERR_MODULE_NOT_FOUND` で落ちる**
(前例 `src/songs/musicxml.ts` が動いているのも、相対 import が型だけだから)。
しかも Vite が解決するアプリ側と vitest では**この失敗が再現しない**ので、気付けない。
判定不能率の閾値 0.3 も `src/core/constants.ts` から借りず、このファイル内の定数にする。

```ts
/** 警告の種類(自由文にせず固定のコードにする。CSV で並べ替え・絞り込みができるように) */
export type WarningCode =
  | "highUndetermined"      // 右手の判定不能率が 0.3 超
  | "undeterminedAsMiss"    // 「判定不能をミス扱い」設定で取られている
  | "noCamera"              // カメラ未起動で運指判定できなかった打鍵がある
  | "targetHandsNotBoth"    // 判定対象の手が「両手」でない
  | "feedbackOffInNormal"   // 通常モードなのにフィードバック音が OFF(条件が成立していない)
  | "countsMismatch"        // アプリ側の集計と数え直しが合わない
  | "selfCheckMismatch"     // 行の内訳の合計がログ件数と合わない
  | "idFormat"              // 参加者 ID が決めた書式になっていない
  | "legacyFormat"          // mode / participantId の無い古い JSON
  | "possibleDuplicate"     // 同じ試行を 2 回保存した疑い
  | "noRightData"           // 右手の判定が 1 件も無い(主指標が出せない = 最も不良な試行)
  | "modeMismatch"          // ID の条件と mode が食い違う(当日のタブ取り違え)
  | "parseError"            // JSON の形が違う(指標は空欄にして 1 行だけ出す)
  | "noNotes";              // 打鍵が 1 つも無い

export interface RunStats { /* 下の CSV の列と 1 対 1 */ }
/**
 * 1 試行ぶんを数える。**例外を投げない**。
 * JSON の形が違うときは、指標を空欄にして warnings に "parseError" を入れた行を返す
 * (1 ファイル 1 行の対応を崩さないため)。
 * 【役割分担】JSON として読めない(構文が壊れている)ファイルは CLI 側でスキップして報告、
 * 読めたが形が違うものはここで "parseError" の行にする
 */
export function computeRunStats(json: unknown, fileName: string): RunStats;
/** 同じ試行を 2 回保存したものを見つける(participantId+songId+件数+先頭時刻が同じ) */
export function markDuplicates(rows: RunStats[]): RunStats[];
```

**数え方の定義(卒論に書く定義そのもの)**

- **運指ミス率 = 運指ミス数 ÷(運指 OK 数 + 運指ミス数)**
  - 分母は「音が正解で、かつ指を特定できた打鍵」。音ミスでの弾き直しは分母に入らない
  - **分母は試行ごとに変わる**(途中で止めた・救済ジャンプで飛ばした・判定不能が多い、など)。
    なので **`fingerJudged`(分母)と `finished`(完走したか)を必ず併記**し、
    中断した試行と完走した試行を取り違えないようにする
  - `kind: "undetermined"` は**分母にも分子にも入れない**(別指標にする)
- **`fingerMiss` は `kind: "miss"` だけ**。アプリの集計欄 `counts.fingerMisses` は
  これに「判定不能をミス扱いした分」を足した値なので、**別の列に分けて出す**
- **手の判定**: `soundResult` が `correct` / `finished` のときの `note.hand` を使う
  (`expectedNotes` は和音で複数あるので使わない)
- **判定不能率 = 判定不能数 ÷(運指 OK 数 + 運指ミス数 + 判定不能数)**
  - 右手の判定不能率 = `rightUndetermined ÷ (rightJudged + rightUndetermined)`
  - **足切りはこの「右手の判定不能率」で行う**(主指標と分母を揃えるため)
  - **右手の分母が 0 のときは必ず `noRightData` の警告を出す**。
    そうしないと、右手が 1 打鍵も判定されなかった**最も不良な試行が「警告なし」に見えてしまう**
- `undeterminedTreatedAsMiss` は `fingerUndetermined` の**部分集合**(内訳列を足し算しないこと)

**行ごとの自己検算**(どれかが合わなければ警告):

- `log.length === fingerOk + fingerMiss + fingerUndetermined + fingerSkipped + fingerNotApplicable`
- `fingerNotApplicable === noteMisses + duplicateIgnored`
- `counts.fingerMisses === fingerMiss + undeterminedTreatedAsMiss`
- `counts.totalNoteOns === log.length`
- `counts.noteMisses === noteMisses` / `counts.undetermined === fingerUndetermined`
  (`notApplicable` が 4 ケースを束ねているので、`noteMisses` の数え方が最も間違えやすい)

**CSV の列**

| 区分 | 列 |
|------|-----|
| 識別 | `file` / `participantIdRaw` / `participant` / `song` / `condition` / `trial` |
| 条件 | `mode` / `songId` / `songTitle` / `exportedAt` / `finished` |
| 主指標 | `rightJudged` / `rightMiss` / **`rightMissRate`** / `rightUndetermined` / `rightUndeterminedRate` |
| 左手 | `leftJudged` / `leftMiss` / `leftMissRate` / `leftUndetermined` / `leftUndeterminedRate` |
| 全体 | `fingerJudged` / `fingerMiss` / `fingerMissRate` / `fingerUndetermined` / `undeterminedRate` |
| 内訳 | `fingerOk` / `undeterminedTreatedAsMiss` / `fingerSkipped` / `fingerNotApplicable` / `duplicateIgnored` |
| スキップ理由 | `noCameraSkipped` / `handNotTargetSkipped` / `noFingerSkipped` |
| 判定不能の理由 | `undetHandNotDetected` / `undetTooFar` / `undetAmbiguous` |
| 進み具合 | `totalNoteOns` / `noteMisses` / `lastEventIndex` / `skippedEventCount` |
| 時間 | `durationSec`(※一時停止中も進むので参考値) |
| 設定 | `set_undeterminedAsMiss` / `set_targetHands` / `set_feedbackEnabled` / `set_clickOnCorrect` / `set_feedbackVolume` |
| アプリ側の集計 | `counts_totalNoteOns` / `counts_noteMisses` / `counts_fingerMisses` / `counts_undetermined` |
| 警告 | `warnings`(コードを `;` でつないだ 1 列) |

- `noteMisses` = `wrongNote` + `skipJump` + 救済で完走した `finished`(`duplicateIgnored` は含めない)
- `skippedEventCount` = `skipJump` と `finished` の `skippedEventIndices` を **Set で合併**して数える
  (素朴に足すと範囲が重なったとき二重に数える)
- 比率は分母 0 なら空欄(0 除算にしない)
- `exportedAt` は Excel が日付として自動変換し、表示が変わることがある(値は壊れない)

**参加者 ID の分解**

手順書で `参加者-曲と条件-試行` の書式に決める(例 `P01-Aon-pre` / `P01-Bof-t1`)。

- `on` = アプリあり条件、`of` = アプリなし条件。**この 1 文字で、pre / post がどちらの条件のものか分かる**
  (pre と post はどちらの条件でも `mode` が `recordOnly` になるため、ID に入れないと復元できない)
- **英数字とハイフンのみ・16 文字以内**(`resultJson.ts` がファイル名を 16 文字で切り、
  英数字・`-`・`_` 以外を `_` に置換するため。`P01-Aon-post` で 12 文字)
- 書式: `^(P\d{2})-([A-Z])(on|of)-(pre|t[1-3]|post)$`
- 分解できなければ `idFormat` の警告を出し、生の文字列だけ載せる(手入力は崩れる前提で扱う)
- **ID の条件と `mode` を突き合わせる**(`modeMismatch`):
  `t1`〜`t3` は `on` → `normal` / `of` → `recordOnly`、`pre` と `post` は常に `recordOnly`。
  **当日のタブ取り違え(B が防ごうとしている事故の本体)を後から検出できる唯一の手段**なので必ず入れる

### A-2. `tools/aggregate-logs.mjs`(新規・CLI)

`tools/musicxml2json.mjs` と同じ作りにする(`from "../src/analysis/logStats.ts"` と**拡張子を明記**)。

```
node tools/aggregate-logs.mjs <JSONの入ったフォルダ> [出力先.csv]
```

- 指定フォルダの `*.json` を読む。**サブフォルダも再帰的に読む**
  (参加者ごとにフォルダを分ける運用になりやすいため)。手順書にもその旨を書く
- 読めないファイルは**スキップして最後に一覧で報告**(止めない)
- 参加者 ID → 保存時刻 の順に並べる
- **CSV は RFC4180 でクォートする**(曲名や ID に `,` `"` 改行が入りうる。
  1 文字ズレると集計が全部狂う)
- **UTF-8 BOM 付きで書く**(BOM が無いと Excel で日本語が文字化けする)
- 最後に「読み込んだ件数 / 警告のある試行の件数 / 警告コードの意味」を日本語で画面に出す

## B. タブを切り替えても曲の選択を保つ

### B-1. `src/components/songSelection.ts`(新規・純 TS・テスト対象)

```ts
/** 保存しておいた曲 ID から、今の一覧の中の曲を決める。無ければ先頭の曲 */
export function resolveSelectedSong(songs: readonly Song[], selectedId: string | null): Song;
```

- **返り値は `songs` の要素そのもの**(`find` の戻り値)を返すこと。
  中で `getAllSongs()` を呼んだりオブジェクトを複製すると参照が毎描画で変わり、
  判定エンジンの作り直し条件(`judgeSongRef.current !== song`)が毎回成立して、
  **打鍵のたびに練習の進行が消える**
- `songs` が空のときは呼ばれない前提(内蔵曲が必ずある)。型は `Song` のままとし、その旨をコメントに書く

### B-2. `src/App.tsx` / `src/components/PracticeScreen.tsx`(変更)

- **選んだ曲の ID だけを App が持つ**(`useState<string | null>(null)`)。
  設定・キャリブレーション・MIDI と同じ扱い。**判定ログは共有しない**
- `PracticeCore` は `selectedSongId` と `onChangeSelectedSong` を props で受け取る。
  曲の一覧(`songList`)は今までどおり自分で持ち、
  表示する曲は `resolveSelectedSong(songList, selectedSongId)` で決める
- **`switchSong` のリセット処理を必ず残す**。
  今の `switchSong` は曲を変えるだけでなく `lastEntry` / `message` / `paused` / `showResult` /
  `onMark(null)` も戻している。暗黙のフォールバックに任せると、
  **一時停止のまま曲が変わる / 直前の判定表示とカメラの打鍵マーカーが前の曲のまま残る**。
  (結果画面は全画面オーバーレイなので、開いている間は曲を切り替えられない。
  当初考えた「空ログを保存できてしまう」経路には届かないが、リセット自体は安く正しいので残す)
  → `switchSong(next)` を「`onChangeSelectedSong(next.id)` + 既存のローカルリセット」に書き換える
- `handleSongRemoved` は今までどおり、選択中の曲が消えたら明示的に `switchSong(next[0])` を呼ぶ
  (`resolveSelectedSong` は保険として残す)

## C. 手順書(`docs/experiment-protocol.md`)の更新

- **6 章の指標の表を A-1 の定義に差し替える**(今の「判定不能 ÷ 打鍵数」は分母が違う。
  音ミス数の定義も `wrongNote` + `skipJump` + 救済完走に直す)
- **主指標は右手の運指ミス率**。足切りも右手の判定不能率 30% 超で行う
- **`finished` が false(中断)の試行の扱い**を決めて書く。
  分母(`fingerJudged`)が小さくなるので、完走した試行と混ぜない
- **参加者 ID の書式**: `P01-Aon-pre`(参加者-曲と条件-試行)。
  試行は `pre` / `t1` / `t2` / `t3` / `post`。英数字とハイフンのみ・16 文字以内
- **保存の順番**: 「保存 → そのあとで『もう一度弾く』」。逆にすると記録が消える
- **タブを切り替えたら曲を確認する**(B で直すが、確認項目として残す)
- **タブを切り替えるたびにカメラが再起動する**。毎回 fps 表示を待つ
- **やり直しの基準**を先に決める(機材トラブル / 30 秒以上止まった / 曲を間違えた)。
  やり直した事実も記録用紙に残す
- **設定は既定のまま全員同じ**(判定不能は「無視」/ 判定対象は「両手」/ 音は ON)。
  変えると数え方や条件が変わる。CSV に設定が出るので後から検出できる
- **JSON はフラットに置くか、参加者ごとのフォルダに置く**(どちらでも集計できる)
- **限界**(卒論の考察に書く): 記録のみモードでも音ミスはカーソルが止まるので本人に伝わる /
  アプリの運指判定自体の正しさは未検証(数人分の動画で確かめるとよい)/ 10 人では検定しない
- 集計スクリプトの使い方を「分析の手順」に追記

## D. `docs/experiment-forms.md`(新規)

印刷して使う書類をまとめる。

- **実験参加の同意書**: 目的 / 所要時間 / やること / **カメラ映像は保存も送信もしない** /
  データは記号で管理し氏名と結びつけない / いつでも中止でき不利益はない /
  **データの保存期間と廃棄方法・管理者** / **あとから取り消せるか(いつまで)** /
  卒業論文と発表で結果を使う / 署名欄
- **事前アンケート**: ピアノ経験年数・楽譜が読めるか・指づかいを意識したことがあるか
- **事後アンケート**: 5 件法 5 問 + 自由記述
- **実験者用の記録用紙**: 参加者 ID / 割り当てパターン / 各試行の保存チェック欄 /
  やり直しの有無と理由 / 気づいたこと

※ 冒頭に「**書式の案であり、大学の様式や倫理審査の要否は指導教員に確認すること**」と明記する。

## 仕様書・README の更新

- 仕様書 **F-13** に「曲の選択はタブ間で共有する。判定ログは共有しない」を 1 行追加
- 仕様書 **13 章**に `src/analysis/` と `tools/aggregate-logs.mjs` を追加
- 仕様書 **変更履歴**に 1 行
- **README** のディレクトリ構成に同じものを追加し、`musicxml2json` と同じく
  **集計スクリプトの使い方**を書く

---

## テスト

`tests/analysis/logStats.test.ts`(新規):

- 運指 OK 2・ミス 1 → `fingerMissRate` が 1/3
- **判定不能は分母にも分子にも入らない**(OK2・ミス1・判定不能3 でも 1/3)
- 判定不能率が正しく出る / **右手と左手で分けて数えられる**
- **音ミスで弾き直しても分母が増えない**(`wrongNote` は `notApplicable`)
- **救済ジャンプの打鍵が分母に入らない**
- **`skippedEventIndices` が重なっても二重に数えない**
- `handNotTarget` は `fingerSkipped` に入り分母に入らない
- `noCameraSkipped` / 判定不能の理由 3 種が数えられる
- 右手の判定不能率 0.3 超で `highUndetermined` / 「ミス扱い」設定で `undeterminedAsMiss`
- `counts` が合わないとき `countsMismatch` / 内訳が合わないとき `selfCheckMismatch`
- 通常モードで音 OFF のとき `feedbackOffInNormal` / 判定対象が両手でないとき `targetHandsNotBoth`
- ID `P01-Aon-pre` が 4 列に分解される / 崩れた ID で `idFormat` が出て生文字列が残る
- 古い形式(mode なし)で `legacyFormat` が出て mode が空欄
- `markDuplicates` が同じ試行の二重保存を見つける
- 分母 0 のとき比率が null / 打鍵 0 件で `noNotes`
- `durationSec` が最初と最後の打鍵の差。打鍵 0 件なら null
- 壊れた JSON(キーが無い)で例外にならず、分かるエラーを返す
- **`mode` と設定がそのまま列に出る**
- 右手の判定が 0 件のとき `noRightData` が出る
- ID の条件と mode が食い違うとき `modeMismatch` が出る(`t1` が `of` なのに `normal` など)
- 形の違う JSON で `parseError` の行が 1 行返る(例外を投げない)

`tests/components/songSelection.test.ts`(新規):

- 保存した ID が一覧にあればその曲を返す / **同じ ID なら同一参照を返す(`toBe`)**
- 無ければ先頭の曲 / `null` でも先頭の曲 / 一覧が 1 曲でも動く

既存 251 件が通ること。

## 確認(ブラウザ・CLI)

1. 「P4: 練習」でロンドン橋を選ぶ → 「実験: 記録のみ」に切り替えても**ロンドン橋のまま**
2. 戻っても同じ。**判定ログは混ざらない**(切り替えると打鍵数が 0 に戻る)
3. **一時停止中に曲を切り替えると一時停止が解除され**、直前の判定表示と打鍵マーカーが消える
4. 曲を削除したとき、先頭の曲に戻って壊れない
5. 記録のみと通常でそれぞれ JSON を保存し、`node tools/aggregate-logs.mjs <フォルダ>` を実行
   → CSV ができる。**Excel で開いて日本語が化けない**
6. CSV の右手の運指ミス率が、手で数えた値と一致する(1 試行を目視で検算)
7. 壊れたファイル・古い形式のファイルを混ぜても止まらず、最後に報告される

## 実装手順(作業単位ごとに commit)

1. 仕様書(F-13・13 章・変更履歴)と README の追記 + 本計画 → commit
2. `src/analysis/logStats.ts` + テスト → commit
3. `tools/aggregate-logs.mjs` + 実データで確認 → commit
4. `songSelection.ts` + テスト + App / PracticeScreen の変更(**リセット書き換えを含む**)
   → ブラウザ確認 → commit
5. 手順書 C の更新 → commit
6. 書類 D の作成 → commit
7. push(開発者の承認を得てから)

## 技術的な注意点・リスク

- **集計の定義を間違えると卒論の数字が全部狂う**。定義はテストで固定し、
  行ごとの自己検算を入れ、1 試行は手で数えて突き合わせる
- **`logStats.ts` の相対 import は型だけ**(A-1 の制約)。値を import すると CLI だけが落ち、
  テストでは気付けない
- CSV の **BOM とクォート**を忘れない(文字化け・列ズレ)
- B の変更で**ログが共有されると F-13 が壊れる**。共有するのは曲 ID だけ。
  切り替えで打鍵数が 0 に戻ることを必ず確認する
- **`switchSong` のリセットを落とさない**(結果画面が開いたまま曲が変わると空ログを保存できる)
- 同意書は法的な助言ではない。**指導教員の確認を前提**と文書に明記する
