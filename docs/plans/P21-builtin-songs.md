# P21 計画: 評価実験で使う曲を内蔵曲にする

> レビュー 1 回目(2026-12-13)の指摘 13 件を反映済み。反映内容は末尾の「レビューで直したこと」参照。

## 目的

評価実験で使う楽譜を、**アプリに最初から入った状態**にする。

今は精度調査の 3 パターンを、実験のたびにアプリの「楽譜を追加(MusicXML)」から
読み込む運用になっている([accuracy-measurement.md:94](../accuracy-measurement.md) /
[experiment-script.md:33](../experiment-script.md))。
しかも「**古い `acc-` を削除してから**読み込む」という注意つき。

これは本番当日に事故りやすい。読み込み忘れ・古い版が残る・タブレットを替えたら消えている、
のどれが起きても実験が止まる。内蔵曲にすれば、サイトを開いた時点で必ずそこにある。

あわせて、課題曲の候補として書き起こした「かわいいオーガスティン」も内蔵曲にする
(開発者要望。2026-12-13 に写真から書き起こし、開発者が音と指番号を確認済み)。

## 仕様書の該当章

- **8.3 初期収録曲** ← 書き換える(内蔵曲の一覧が変わるため)
- **F-04 楽曲選択**(172 行目)← 「バイエルの練習曲など」が実態と違う(内蔵曲にバイエルは 1 曲も無い)。直す
- **8 章冒頭**(381 行目)← 「元データはバイエルの運指付き MusicXML」も同様。直す
- **2.1 やること**(57 行目)← 「バイエルの練習曲 数曲から開始」も同様。直す

※ 直さないもの(履歴・例示・候補として正しいもの): 仕様書 388 行目(JSON スキーマの例示)、
487 行目(11 章 P5 の履歴)、`CLAUDE.md` の進捗ログ、`experiment-song-criteria.md` の楽曲候補表
- 8.1 楽曲データ形式 / 8.2 変換スクリプト / F-09 / F-11(変更なし。既存の仕組みに乗せるだけ)

※ F-04 の「曲名・難易度・小節数を表示」が未実装(`<option>` は曲名だけ)なのは**今回は触らない**。
別件で、実験には関係しない。

## 追加する 4 曲

| 曲 ID | 曲名 | 元ファイル | 打鍵 | イベント | 用途 |
|---|---|---|---|---|---|
| `augustin` | かわいいオーガスティン | `gakufu/augustin.musicxml` | 48 | 48 | 課題曲の候補(実験 2) |
| `acc-a-single` | A 単音 | `gakufu/acc-a-single.musicxml` | 33 | 33 | 精度調査(実験 1) |
| `acc-b-chord` | B 和音 | `gakufu/acc-b-chord.musicxml` | 33 | **13** | 精度調査(実験 1) |
| `acc-c-thumbunder` | C 指くぐり | `gakufu/acc-c-thumbunder.musicxml` | 30 | 30 | 精度調査(実験 1) |

**「打鍵」と「イベント」は別物。** 画面の「次に弾く音(1 / N)」の N は**イベント数**
([PracticeScreen.tsx:629](../../src/components/PracticeScreen.tsx))。B は和音なので
33 打鍵 = 13 イベント。手順書の確認項目がここを取り違えている(後述)。

曲名は MusicXML の `<work-title>` が自動で入る([musicxml.ts:396](../../src/songs/musicxml.ts))。
ただし現在の work-title は `A-単音`(ハイフン)で、手順書・テストの表記 `A 単音`(スペース)と
**食い違っている**。→ `tools/gen-accuracy-patterns.py` のタイトルをスペース表記に直して
`gakufu/acc-*.musicxml` を作り直す(音符は一切変わらない。タイトル文字列だけ)。
正本を 1 つに保つため、`--title` での上書きはしない。

**`gakufu/print-only/` の ng 版は入れない。** あれは紙に印刷して参加者に見せるためのもので、
アプリは ok 版の譜面で判定する(ng 版をアプリに入れると、指示どおり弾いたのに
「運指ミス 0」になってしまい、検出率が測れない)。

## 対象ファイル

### 先に直す(仕様書)

1. `piano-fingering-app-spec.md` — 8.3 を書き換え / F-04 と 8 章冒頭のバイエル記述を直す / 変更履歴に 1 行

### 作り直す

2. `tools/gen-accuracy-patterns.py` — タイトルを `A 単音` / `B 和音` / `C 指くぐり` に
3. `gakufu/acc-*.musicxml` と `gakufu/print-only/acc-*-ng.musicxml` — 再生成(タイトルだけ変わる)

### 生成する

4. `src/songs/augustin.json` / `acc-a-single.json` / `acc-b-chord.json` / `acc-c-thumbunder.json`

`tools/musicxml2json.mjs` で生成する(仕様書 8.2)。手書きしない。

### 直す(コード)

5. `src/songs/index.ts` — 4 曲を import して `builtinSongs` の**末尾**に足す
6. `src/songs/musicXmlStore.ts` — 4 曲の `?raw` を import して `builtinMusicXml` に足す

### 直す(テスト)

7. `tests/songs/musicXmlStore.test.ts` — 新しい `?raw` import 4 本すべてに `vi.mock` を足す

   ※ `?raw` は vitest でも実ファイルを解決できるので **mock は必須ではない**。
   既存の流儀に揃えるために足すだけ。**テスト B は mock なしで書ける**
8. **新規テスト 2 本**(下の「機械で守ること」参照)

### 直す(手順書)

9. `docs/accuracy-measurement.md:100` — **「削除 + 読み込み + 確認」が 1 行に混ざっている**。
   読み込みだけ消し、**`acc-` の削除チェックは残す**。括弧内の「(2) が付いて」は事実と違うので直す
10. `docs/experiment-script.md:33-36` — 同上。**`acc-` の削除チェックと課題曲の読み込みは残す**。
    36 行目の「1 / 33 のように 30 以上」の例示は A の値なので、A/B/C の 3 行に分ける
11. `docs/experiment-song-criteria.md:70-75` — **消さない**。ここは「課題曲を決めたあと」の手順で
    今も正しい(課題曲は内蔵化しない)。内蔵曲にする選択肢を 1 行足すだけ
12. `docs/experiment-protocol.md:72` — 課題曲は**今までどおり読み込みが必要**だと明記
13. `README.md` — 19 行目の内蔵曲一覧を新しく / 21 行目の「残件: バイエル曲データの投入」が
    8.3 の書き換えで宙に浮くので処理 / 内蔵曲にする手順に `musicXmlStore.ts` への登録を追記
14. `CLAUDE.md` — 進捗ログに 1 行

## 機械で守ること(今回いちばん大事)

### テスト A: コミットした JSON が MusicXML と一致している

この変更のあと、同じ曲について正本が 2 つになる。

- **判定に使う運指** = `src/songs/<id>.json`(コミットする生成物)
- **画面と紙に出る運指** = `gakufu/<id>.musicxml`(`?raw` と `tools/print-score.html`)

既存の [accuracyPatterns.test.ts](../../tests/songs/accuracyPatterns.test.ts) は
`gakufu/` をテスト実行時に変換して検べているので、**コミット済み JSON が古いままでも全部通る**。

進捗ログの P20 に「※ A のクロス・B の 2-4-5・C の指くぐりが実際に弾けるかは要試奏」と
残っており、`gen-accuracy-patterns.py` での作り直しはこれから起きる見込みが高い。
作り直して JSON を更新し忘れると、**参加者が見る紙は新しい運指・アプリの判定は古い運指**に
なり、検出率も誤警報率も静かに壊れる。当日も集計時も気付けない。

→ **「`src/songs/<id>.json` が、対応する MusicXML を変換した結果と完全一致する」
テストを足す。** 新しい 4 曲だけでなく、XML を持つ既存の内蔵曲
(`kakkou` / `london-bridge` / `long-long-ago`)も対象にする。

**`<id>.musicxml` という決め打ちでは書けない。** 2 つの理由で落ちる。

- `london-bridge` の XML は **`gakufu/ロンドン橋.musicxml`**(ファイル名が曲 ID と違う)
- `kakkou` と `london-bridge` の `<work-title>` は **「無題のスコア」**(曲名は CLI の
  `--title` で付けた)。meta を渡さずに変換すると title が合わず必ず落ちる

→ **テストの中に曲ごとの表を持つ。**

| id | xmlFile | title | difficulty |
|---|---|---|---|
| `kakkou` | `gakufu/kakkou.musicxml` | かっこう | 1 |
| `london-bridge` | `gakufu/ロンドン橋.musicxml` | ロンドン橋 | 1 |
| `long-long-ago` | `gakufu/long-long-ago.musicxml` | ロング ロング アゴー | 1 |
| `augustin` | `gakufu/augustin.musicxml` | かわいいオーガスティン | 1 |
| `acc-a-single` | `gakufu/acc-a-single.musicxml` | A 単音 | 1 |
| `acc-b-chord` | `gakufu/acc-b-chord.musicxml` | B 和音 | 1 |
| `acc-c-thumbunder` | `gakufu/acc-c-thumbunder.musicxml` | C 指くぐり | 1 |

**`doremi` は入れない。** 手書きの JSON で元の MusicXML が存在しないため
([musicXmlStore.ts:51](../../src/songs/musicXmlStore.ts))。

書き方:

- XML は **`fs.readFileSync`** で読む(`?raw` は使わない。mock の話が絡むだけで得が無い)。
  `accuracyPatterns.test.ts` が既に同じ形で動いており、cwd はプロジェクトルートで確定
- 比較は **オブジェクト丸ごと `toEqual`**。`events` だけ比べると曲名のずれを拾えず、
  「**タイトルを変えたのに JSON を作り直し忘れた**」(今回まさにやる操作)を捕まえられない
- 置き場所は `tests/` 配下([vite.config.ts](../../vite.config.ts) の `include`)

### テスト B: 曲のレジストリと楽譜のレジストリが揃っている

[musicXmlStore.ts:45](../../src/songs/musicXmlStore.ts) のコメントが
「片方だけだと曲は増えたのに楽譜だけ出ない」と警告しているが、**それを確かめるテストが無い**
(`tests/` から `src/songs/index.ts` を import しているテストは 0 件)。

→ 「`builtinSongs` のうち `doremi` 以外はすべて `builtinMusicXml` にキーを持つ」
テストを足す。曲が 8 本に増えて目視確認の負担が上がるぶん、割に合う。

## 手順

1. 仕様書(8.3 / F-04 / 8 章冒頭 / 変更履歴)を直して commit
2. `gen-accuracy-patterns.py` のタイトルを直して `gakufu/` を再生成 → `npm run test` が通ることを確認して commit
3. 変換スクリプトで JSON を 4 本生成し、打鍵数・手・指番号を検算して commit
4. `index.ts`(末尾に追加)と `musicXmlStore.ts` の **両方** に登録
5. テストの `vi.mock` を足し、テスト A・B を書く → `npm run test`
6. `npx tsc --noEmit` と `npm run build`
7. 開発サーバで曲一覧に 8 曲出ること・新しい 4 曲すべてで楽譜が出ることを確認
8. 手順書 5 つと README を直して commit
9. 進捗ログに追記して commit

## 気をつけること(先に潰す)

### ① 既にタブレットに読み込んである追加曲は、曲名が違うので見つけにくい

追加曲の ID は `user-<時刻>` なので内蔵曲と**衝突しない**([userSongs.ts:122](../../src/songs/userSongs.ts))。
曲名も衝突しない。**追加曲の曲名はファイル名**だから
([SongImport.tsx:93](../../src/components/SongImport.tsx)「曲名はファイル名を優先する」)。

つまりタブレットには **`acc-a-single`(古い追加曲)と `A 単音`(新しい内蔵曲)が、
別の曲に見える形で並ぶ**。`makeUniqueTitle` は読み込んだ瞬間に 1 回呼ばれるだけなので、
あとから `(2)` が付くことはない。

→ 手順書のチェックは現行の [experiment-script.md:33](../experiment-script.md) の文言、
**「曲一覧から `acc-` で始まる曲をすべて削除する」を残す**。
「`(2)` が付いた曲を削除」に書き換えてはいけない(**引っかからなくなる**)。

### ② 課題曲 A・B は内蔵化しない。読み込み手順を丸ごと消さない

課題曲は 2026-12-14 の先生との相談で決まる。`gakufu/task-a` `task-b` は今回の対象外。
[experiment-protocol.md:72](../experiment-protocol.md) の「課題曲 A・B が曲の一覧に
入っているか確認」もそのまま残る。

→ 手順書から消すのは**精度調査 3 本の読み込みだけ**。課題曲の読み込み手順は残す。
消すと当日に課題曲が無い、という事故になる。

### ③ 「30 以上か確認」が B 和音で破綻している(既存の手順書バグ)

[experiment-script.md:36](../experiment-script.md) の
「『次に弾く音(1 / 33)』のように **30 以上**になっているか確認」は、
画面の分母がイベント数なので **B 和音では 13** になり、当日「古い版だ」と誤判断する。

→ **A=33 / B=13 / C=30** と具体値を書く。[accuracy-measurement.md:100](../accuracy-measurement.md) も同じ。

### ④ 曲一覧が 4 曲 → 8 曲になる

実験中に選び間違える余地が増える。曲名を手順書の表記と完全に一致させる(上述)。
**`builtinSongs` の末尾に足す**こと。先頭に入れると既定曲が `doremi` から変わる
([songSelection.ts:25](../../src/components/songSelection.ts) は該当 ID が無いとき `songs[0]` に戻る)。

### ⑤ 著作権

- オーガスティンの**旋律**はドイツの古い曲で問題ない。**左手の伴奏は入れない**
  (教本の 1990 年の編曲。公開リポジトリに置けない)。右手だけなのはそのため
- **指番号は、卒論では「自分で決めた」と書けるようにしておく**
  ([experiment-song-criteria.md](../experiment-song-criteria.md) の 5 項)
- 精度調査の 3 つは自作なので問題なし

### ⑥ 判定ログの曲 ID が変わる(悪化はしない)

今まで追加曲なら `user-<時刻>`、内蔵曲にすると `acc-a-single`。
[logStats.ts](../../src/analysis/logStats.ts) は曲 ID で分岐していない(条件は参加者 ID の
正規表現から取る)ので**集計への影響なし**。二重保存の検出
([logStats.ts:464](../../src/analysis/logStats.ts) の `markDuplicates`)は ID が端末間で
揃うぶん**むしろ良くなる**。ただし**採取済みのパイロットログと混ぜると ID が揃わない**。

### ⑦ 配布物が約 67KB 増える

新しい XML 約 35KB(`?raw` で JS に文字列として入る)+ JSON 約 32KB。
現在の `index-*.js` は 556KB なので誤差の範囲だが、PWA の precache 対象なので
タブレットの初回取得が少しだけ重くなる。問題にはならない見込み。

## 完了条件

- [ ] 仕様書の 8.3 / F-04 / 8 章冒頭が実態と合っている
- [ ] `npm run test` が全部通る(現在 341 件 + 追加ぶん)
- [ ] **テスト A**(JSON と MusicXML の一致)が入っていて、わざと JSON を壊すと落ちる
      (確認したら `git checkout` で**必ず戻す**)
- [ ] **テスト B**(曲と楽譜のレジストリが揃っている)が入っている
- [ ] `npx tsc --noEmit` が無警告 / `npm run build` が通る
- [ ] 曲一覧に 8 曲出て、既定で選ばれる曲が変わっていない
- [ ] 新しい 4 曲すべてで**楽譜が表示される**(F-11)
- [ ] 新しい 4 曲すべてで**全打鍵に指番号が付いている**(無いと運指判定されない)
- [ ] 手順書から精度調査 3 本の読み込みが消え、**`acc-` の削除チェックと課題曲の読み込みは残っている**
- [ ] 手順書の確認項目が A=33 / B=13 / C=30 になっている
- [ ] README の内蔵曲一覧が新しく、内蔵曲にする手順に `musicXmlStore.ts` が書かれている
- [ ] 進捗ログに 1 行追記されている
- [ ] **公開サイト(GitHub Pages)をタブレットで開いて 8 曲出る・楽譜が出る**(PWA のキャッシュがあるので再読み込み 2 回)← **開発者に確認を依頼する**

## やらないこと

- ng 版(`gakufu/print-only/`)をアプリに入れること
- 課題曲 A・B(`task-a` / `task-b`)を内蔵化すること
- オーガスティンの左手を足すこと
- 曲名に `【精度測定】` のような接頭辞を付けること(手順書 4 つを道連れに直すことになる)
- F-04 の「難易度・小節数の表示」を実装すること
- 課題曲をオーガスティンに決めること(相談は 2026-12-14。候補として入れるだけ)

## レビューで直したこと(1 回目)

| # | 指摘 | 対応 |
|---|---|---|
| 1 | JSON と MusicXML の二重正本。ずれてもテストが通る | テスト A を追加(既存 3 曲も対象) |
| 2 | 「`(2)` が付く」は誤り。追加曲の曲名はファイル名 | 現行の「`acc-` を削除」を残す方針に変更 |
| 3 | `experiment-script.md` / `experiment-song-criteria.md` が対象外だった | 対象ファイルに追加 |
| 3 | 課題曲の読み込み手順まで消す恐れ | 「やらないこと」と気をつけること②に明記 |
| 4 | 曲名が手順書と不一致(`A-単音` 対 `A 単音`) | 生成スクリプトのタイトルを直して再生成 |
| 5 | 「30 以上」チェックが B 和音(13)で破綻 | A=33 / B=13 / C=30 と具体値に |
| 6 | 2 つのレジストリの同期を誰も検べていない | テスト B を追加 |
| 7 | 完了条件がローカル確認で閉じている | タブレットでの公開サイト確認を追加 |
| 8 | README が対象外。内蔵曲一覧も既に古い | 対象ファイルに追加 |
| 9 | 仕様書 F-04 と 8 章冒頭のバイエル記述も実態と違う | 対象に追加 |
| 任意 | 先頭に足すと既定曲が変わる | 「末尾に足す」と明記 |
| 任意 | 接頭辞を付ける案 | 採らない(「やらないこと」に記載) |
| 任意 | 配布物が 67KB 増える | 気をつけること⑦に記載 |

## レビューで直したこと(2 回目)

1 回目の指摘 13 件は反映できていた。2 回目で出た分:

| # | 指摘 | 対応 |
|---|---|---|
| 致命 1 | テスト A は `<id>.musicxml` 決め打ちだと必ず落ちる(ロンドン橋はファイル名が違う / かっこう・ロンドン橋は work-title が「無題のスコア」) | テストに曲ごとの表を持つ。比較は `toEqual` 丸ごと。`doremi` は対象外 |
| 2 | `accuracy-measurement.md:100` は「削除+読み込み+確認」の複合行。機械的に消すと削除チェックが片側だけ消える | ファイルごとに「消す/残す」を一意に書いた |
| 3 | `experiment-song-criteria.md` の読み込み手順は課題曲用で、消すと計画の②と矛盾 | 「消さない。1 行足すだけ」に変更 |
| 4 | 仕様書 2.1(57 行目)のバイエル記述が漏れ / README の「残件」も宙に浮く | 両方を対象に追加。直さない箇所も列挙 |
| 任意 | `?raw` は vitest で解決できるので mock は必須ではない | 注記を追加(テスト B は mock なしで書ける) |
| 任意 | `experiment-script.md:36` の例示が A の値のまま | A/B/C の 3 行に分ける |
| 任意 | テスト A の「わざと壊す」確認の戻し忘れ | `git checkout` で戻すと明記 |
| 任意 | テスト A に `doremi` を入れない | 明記 |

**実測で確認が取れたこと**(2 回目のレビューより):

- 打鍵/イベント数は計画の表どおり(B は 33 打鍵 = 13 イベント)
- `gen-accuracy-patterns.py` は完全に決定的。タイトルだけ変えても**音符は byte 単位で不変**
- `accuracyPatterns.test.ts` の `label` は `describe()` の表示名だけで、実データは
  `title` を明示的に渡しているため**タイトル変更で落ちない**
- ng のタイトルの接尾辞「(わざと違う指)」は保たれる。`acc-ng-fingering.json` のキーは
  ファイル名なので**無影響**
- 曲ごとの meta 表を渡せば、既存 3 曲は `src/songs/*.json` と**完全一致する**
