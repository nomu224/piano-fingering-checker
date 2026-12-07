# P17: 横持ちレイアウトで画面を使い切る(余白をなくす)

> 第 3 版。サブエージェントのレビューを 2 周して、計 22 件の指摘を反映した。

## 背景

指導教員にアプリを見せたところ「レイアウトが良くない」と指摘された。
開発者からも「余白が多い / 手の形(F-12)が小さくて見づらい」と報告があった。

Android タブレット(1920×1200・フルスクリーン)の実測:

| 場所 | 現状 | 問題 |
|------|------|------|
| 画面下 | **y=847〜1139 の 292px が空**(画面の 27%) | 何も置かれていない |
| 指の図(F-12) | SVG が **192×56px 固定** | 列は幅 約740px あるのに中身が 26% |
| カメラ | 約 243×182px | `16dvh` 基準 + **インライン `maxWidth: 480`** で頭打ち |
| 楽譜(F-11) | 1130×542px | OSMD の `zoom` が **0.6 固定** |

原因は「960×600 に収める」ことだけを目標に作ってあり、余った場所を配る仕組みがないこと。

## 目的

横持ちの大きい画面で、**右と下の余白をなくし、今あるものを大きくする**。

## ★ 設計の核: 変更はすべて新しいメディアクエリの中だけに書く

```
@media (orientation: landscape) and (min-width: 1200px) and (min-height: 700px)
```

**flex の足場も含めて、CSS の追加はすべてこの中に書く。**
既存の横持ちクエリ(≥800×500)・縦持ち・既定のスタイルは **1 行も変えない**。

理由(レビュー指摘):

- 既存クエリ(≥800×500)は **960×600 にも当たる**。そこに手を入れると
  「960×600 でスクロールなし」(2026-10-19 に確認した条件)を壊す
- 列を flex 化すると、中の要素(`next-note` の `margin: 8px 0`、`.finger-strip` の `margin: 4px 0`、
  `cameraArea` の `marginBottom: 12` など)の**隣接マージンの相殺が止まり、高さが数十 px 増える**。
  ギリギリで収めている 960×600 ではこれだけで溢れる
- ≥800×500 には当たるが ≥1200×700 には当たらない帯(1366×768 のノート PC 等)では、
  列だけ伸びて楽譜もカメラも据え置きになり、**伸びた箱に白い空白ができて今より悪くなる**

こうすれば「小さい画面は変えない」が**検証ではなく構造で保証**される。

## 仕様書の該当章

- **9 章**「視認性(遠目でも分かる大きな表示)を優先」「横持ちでは…スクロールなしで収まる」
  「隠すだけで、いつでも開いて使える」→ **仕様変更ではなく、実現度を上げる修正**
- **F-11** 楽譜表示 / **F-12** ミスした指の図示 / **F-13** 記録のみモード / **10 章** 非機能要件

## やらないこと(スコープ外)

- **片手だけ表示する切り替えはやらない。** F-12「左右の手の指を常に並べて表示する」の
  仕様変更になる。開発者の判断で今回は見送り
- 楽譜のカーソル表示(F-11 段階 2)の仕様 / 新しい設定項目 / P2・P3 のレイアウト
- **`CalibrationDebug.tsx` 397 行と `CameraDebug.tsx` 124 行のインライン `maxWidth` は
  そのまま残す。** 触ると P3 が崩れる

## 禁止事項

- **`height: 100dvh` + `overflow: hidden` にしない。** 折りたたみ(`<details>`)を開いた中身が
  切られて操作できなくなり、9 章「隠すだけで、いつでも開いて使える」と F-02 を壊す。
  必ず `min-height` にする
- **video / canvas に `max-height` を付けない**(`src/index.css` 106〜110 行)。
  高さを抑えたいときは `.cam-frame` の**幅**を縦横比から逆算する
- **`.finger-strip-svg` に `max-height` / 固定 `height` を付けない。**
  付けた瞬間 `preserveAspectRatio`(既定 meet)が効いて SVG の内側に余白が復活し、
  図は大きくならない。`height: auto` + `max-width` で高さを制御する
- **`.score-view` の `max-height` を外さない。** 下の手順 3 を参照
- 折りたたみを条件レンダリングにしない(`<details>` 常時マウント)

## 対象ファイル

| ファイル | 変更 |
|----------|------|
| `src/index.css` | 新クエリを追加。既存の規則はコメント修正(手順 7)以外いじらない |
| `src/App.tsx` | 外側の `<div>` に `className="app-shell"` を付けるだけ |
| `src/components/PracticeScreen.tsx` | `practice-screen` クラス / インライン `maxWidth` を CSS へ / `zoom` を渡す |
| `src/components/FingerMissView.tsx` | SVG の `width`/`height` 直書きをやめる |
| `src/components/scoreZoom.ts` | **新規**(純関数) |
| `tests/components/scoreZoom.test.ts` | **新規** |

## 手順

### 1. クラスを足す(JSX 側。サイズは変えない)

- `App.tsx`: 外側の `<div>` → `<div className="app-shell">`
- `PracticeScreen.tsx`: ラッパーを
  `className={"practice-screen" + (musicXml ? " with-score" : "")}` にする

### 2. 新クエリで高さを配る(下の余白 292px)

`flex: 1 1 auto` を足すだけでは足りない。`.practice-top` と `.with-score .practice-main` が
**`align-items: flex-start`** なので、中の列は内容の高さで止まり、
**空白が画面下から行の内側へ移動するだけ**になる。

新クエリ内に書く:

- `#root { min-height: 100dvh; display: flex; flex-direction: column; }`
- `.app-shell` / `.practice-screen` … `flex: 1 1 auto; display: flex; flex-direction: column; min-height: 0;`
- `.practice-main` … `flex: 1 1 auto; min-height: 0;`
  **`with-score` が付かない側(「楽譜を隠す」状態)も flex 列にする**。
  ヘッダのワンクリックで入る状態なので、ここで空白が残ると意味がない
- `.with-score .practice-main` / `.practice-top` … `align-items: stretch`
- `.practice-score` / `.practice-cam` / `.practice-info` … `display: flex; flex-direction: column; min-height: 0;`

### 3. 楽譜は「上限 dvh は残したまま」大きくする ★第 2 版の誤り

第 2 版は `.with-score .score-view { max-height: none }` としていたが、これは必ず溢れる。

`#root` は(禁止事項どおり)`min-height: 100dvh` なので、**flex コンテナの高さは内容で決まる**。
内容が 100dvh を超えると**コンテナが伸びてページがスクロールするだけ**で、
`flex-shrink` は発動せず子は圧縮されない。楽譜は**内容の高さが自分で決まる唯一の要素**なので、
上限を外すと OSMD が描いた自然高さが素通しになる。

- `.with-score .score-view` … `flex: 1 1 auto; min-height: 0;` を足し、
  **`max-height` は dvh のまま残す**(新クエリでだけ引き上げる)。`overflow: auto` は維持
- `src/components/scoreZoom.ts` に純関数 `scoreZoom(vw, vh)` を作る。
  戻り値は **0.6 / 0.8 / 1.0 の段階値**(量子化)
  - **CSS の新クエリと条件を一致させる**: `vw >= 1200 && vh >= 700 && vw > vh`
    を満たさないときは必ず **0.6** を返す。
    揃っていないと、縦長モニタ(例 1200×1300)で**レイアウトは小画面のまま楽譜だけ大きくなる**
  - CSS 側と `scoreZoom.ts` の両方に「もう一方と条件を揃えること」とコメントを書く
  - `src/core/` には置かない(core は UI・ブラウザ API 非依存。
    既存の `feedbackGate.ts` / `scoreCursor.ts` と同じ置き方)
- `tests/components/scoreZoom.test.ts`: 境界(**1199×700 / 1200×699 / 1200×1300 の縦長**)と、
  **わずかな変化では戻り値が変わらないこと**(量子化)を含める
- `PracticeScreen` は画面サイズを state で持ち、**resize をデバウンス**して更新する。
  `ScoreView` の描画 effect は依存が `[musicXml, zoom]` で、zoom が変わると
  `innerHTML = ""` → `load()` → `render()` をやり直すため、連続値を渡すと楽譜が点滅し
  再読込中の打鍵を取りこぼす

### 4. 指の図を列の幅いっぱいにする(右の余白)

- `FingerMissView.tsx`: `<svg>` から `width` / `height` 属性を外し
  `className="finger-strip-svg"` を付ける。**viewBox と中の座標は一切変えない**
  (指番号・緑枠/赤塗りも viewBox 単位なので一緒に拡大される)
- **既定のスタイル**(縦持ち・狭い画面)に `.finger-strip-svg { width: 100%; height: auto; max-width: 192px; }`
  を足す。今と同じ見え方になる
- **新クエリ**: `.finger-strip` を縦並び(`flex-direction: column`)にして
  SVG を列の幅いっぱいに、キャプションを下に回す
  - `.finger-strip` には既に `align-items: center` が付いている。column になると意味が
    「横方向の中央寄せ」に変わるので、**どちらに揃えるかを決めて明示的に書く**
  - `max-width` は `calc(<N>dvh * 192 / 56)` の形で高さ予算から逆算する(`.cam-frame` と同じ書き方)
  - **キャプションに `min-height` を入れる。** キャプションは 0〜3 行 +「他 N 件」+ 凡例で
    行数が変わる。縦並び + `align-items: stretch` だと、**ミスした瞬間に
    カメラ列や楽譜列の高さまで跳ねる**(`judgment-text` の `min-height: 44px` と同じ理由)

### 5. カメラを大きくする

- `PracticeScreen.tsx` 226 行の **インライン `maxWidth: 480` を CSS へ移す**。
  インラインは CSS より強いので、残すと `dvh` を上げても 480px で止まる
  (同じ失敗が `src/index.css` 49〜51 行に記録済み)。
  `transform`(ミラー表示)は動的なのでインラインのまま残す
- 既定のスタイルに `.practice-cam .cam-frame { max-width: 480px; }` を足す(今と同じ)
- 新クエリで `max-width` と `width` の `dvh` 係数を上げる。**幅だけを変える**

### 6. 実測して係数を決める

ブラウザで開き、手順 3〜5 の `dvh` 係数と拡大率の段階を実測で詰める。
既存 CSS も「画面の高さの約 1/3 に収まるよう逆算」と実測で決めている。

### 7. コメントの修正

`src/index.css` 235〜236 行の「ミスした指の図は、横持ちではカメラ映像に重ねる」は
**対応する CSS 規則が存在せず実態と合っていない**(実際は練習情報の列に普通に置かれている)。
今回この周辺を触るので実態に合わせて直す。嘘のコメントは次の作業で判断を誤らせる。

### 8. 仕上げ

- CLAUDE.md 末尾の進捗ログに 1 行追記 / 作業単位ごとに日本語メッセージで commit

## 完了条件

測り方がぶれないよう、すべて式で書く(2026-10-19 / 2026-11-23 と同じ粒度)。
折りたたみは全部閉じた状態で測る。

### 大きい画面(1920×1200)
- [ ] **縦スクロールが出ない**: `documentElement.scrollHeight <= documentElement.clientHeight`
      …… 楽譜あり / 楽譜を隠す / 記録のみ の **3 状態すべて**
- [ ] 画面下の空白 `innerHeight − 最後の要素の getBoundingClientRect().bottom` < **100px**(今 292px)
- [ ] 指の図の幅 `SVG の幅 ÷ .practice-info の幅` ≥ **0.6**(今 0.26)
- [ ] SVG の内側に余白が出ていない: **実寸の縦横比が 192:56(±5%)**
      (letterbox が出ると比が崩れる。これが唯一の客観的な検出法)
- [ ] 楽譜の下の空白 `score-view の clientHeight − OSMD の svg の高さ` < **100px**

### 新クエリの下端(1200×700)★最も溢れやすい
- [ ] **縦スクロールが出ない。** `dvh` 分は比例縮小するが、ヘッダ 16px・タブ 13px・
      `button { min-height: 36px }`・`judgment-text` の `min-height`・折りたたみの summary など
      **固定 px は縮まない**ので、画面に対する占有率が上がる

### 評価実験への影響(F-13)★重要
- [ ] 同じ画面サイズで、**練習タブと記録のみタブの楽譜の大きさ・カメラの大きさが同じ**。
      違うと「支援あり/なし」の 2 条件で見ている楽譜が変わり、実験の交絡になる
- [ ] **記録のみタブの右列に空白が残るのは許容する。** F-13 は判定文字・指の図・集計を
      出さないので必然。「空白を埋めるために記録のみだけカメラを大きくする」のは
      まさに交絡を作る解決なので**やらない**。記録のみ側の条件は「崩れない・スクロールが出ない」だけ

### 壊していないこと
- [ ] **960×600 で縦スクロールが出ない**(CSS が 1 行も変わらないので構造的に保証されるが、答え合わせする)
- [ ] 390×844(スマホ縦持ち)で崩れない。**指の図が今と同じ 192px 幅**
- [ ] **P2 カメラ確認・P3 キャリブレーション**が 1920×1200 / 960×600 で崩れない
- [ ] 折りたたみを開いて中身が切れずに操作できる
- [ ] **折りたたみを閉じたまま PC キーボードで弾ける**(2026-10-19 に確認した条件)
- [ ] 楽譜のカーソルが正しい音の位置に出る。
      **ウィンドウサイズを変えた直後・演奏中**も含める(zoom が変わると再読込が走る)
- [ ] 1920×1200 で **fps 表示が従来と同等**(10 章。CSS 拡大は MediaPipe の処理解像度と
      canvas の内部解像度を変えない、という前提の答え合わせ)
- [ ] `npm run test` が通る(既存 292 件 + `scoreZoom` の新規分)
- [ ] `npm run build` が通る
