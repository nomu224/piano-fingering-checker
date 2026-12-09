# P19: ミスした指の図を「その曲が使う手」だけにする

## 目的

ミスした指の図(F-12)は今、曲に関係なく **左手と右手を必ず並べて** 表示している。
しかし「ロング ロング アゴー」は右手だけの曲なので、左手は一度も色がつかない。
評価実験の主指標も右手の運指ミス率なので、実験中は左手がずっと灰色のまま残る。

ビープが鳴った一瞬だけ見る図なので、関係のない手が視界の半分を占めるのは邪魔。
**その曲が使っている手だけを出す**ようにする。

開発者の判断(2026-12-09):「曲が使っている手だけ出す方法でよい」。
大きさは変えない(楽譜の高さを削らないため。後述)。

## 仕様書の該当章

- F-12(ミスした指の図示)… 「左右の手の指を**常に**並べて表示する」を書き換える必要がある
- F-07(設定: 判定対象の手 `targetHands`)
- 8.1(楽曲スキーマ: `Note.hand`)

**仕様変更なので、実装前に仕様書を直す。**

## 何を出すか(決め方)

出す手 = **その曲に出てくる手** ∩ **判定対象の手の設定(F-07)**

- 曲に出てくる手: `song.events[].notes[].hand` を集める
- `settings.targetHands` が `"R"` / `"L"` ならその手だけに絞る(`"both"` なら絞らない)
  - 理由: 設定で対象外にした手は `skipped: handNotTarget` になり運指ミスが起きない(7.3)。
    出しても永久に灰色なので、曲の場合と同じく邪魔になる
- **絞った結果が空になったら、曲に出てくる手に戻す**
  (例: 右手だけの曲で設定が「左手のみ」。判定自体が起きないが、図が空だと壊れて見える)
- 曲が無い(未選択)ときは今までどおり両手

表示順は左手 → 右手で固定(今と同じ。手が 1 つなら 1 つだけ)。
片手の中の指の並び(右手は親指が左端)は**変えない**。

## 対象ファイル

| ファイル | 変更 |
|---|---|
| `piano-fingering-app-spec.md` | F-12 の表示内容を書き換え + 変更履歴に 1 行 |
| `src/components/fingerMiss.ts` | `visibleHands(song, targetHands)` を追加(純 TS) |
| `src/components/FingerMissView.tsx` | `hands` prop を受け、viewBox の幅を手の数から計算 |
| `src/index.css` | 図の最大幅の計算から `192` の直書きを外す(3 か所) |
| `src/components/PracticeScreen.tsx` | 2 か所の `<FingerMissView>` に `hands` を渡す |
| `tests/components/fingerMiss.test.ts` | `visibleHands` のテストを追加 |
| `CLAUDE.md` | 進捗ログ 1 行 |

## 手順

### 1. 仕様書を直す(実装より先)

F-12 の「左右の手の指を常に並べて表示する」を
「**その曲が使っている手**(判定対象の手の設定で絞られるときはその範囲)の指を並べて表示する」に変更。
変更履歴に理由(右手だけの曲・実験が右手だけ)を書く。

### 2. `visibleHands` を足す(`src/components/fingerMiss.ts`)

```ts
export function visibleHands(
  song: Song | null,
  targetHands: "both" | "R" | "L",
): Hand[]
```

- `song` が null → `["L", "R"]`
- 曲に出てくる手を集め、`["L","R"]` の順に並べる
- `targetHands` が both 以外ならその手に絞る。空になったら絞る前に戻す
- 曲に手が 1 つも無い(壊れたデータ)→ `["L", "R"]`

`src/components/fingerMiss.ts` は UI に依存しない純 TS なのでテストを書く。

### 3. `FingerMissView` を手の数に対応させる

- `Props` に `hands?: Hand[]`(既定 `["L","R"]`)を足す
- `SVG_W` を定数ではなく `hands.length` から計算する
  (`HAND_W * n + HANDS_GAP * (n - 1)`)
- `hands.map()` で描く。x0 は index から計算
- **キャプションは出す手のミスだけに絞る**(出していない手のミスが文字だけ出ると意味が分からない)

### 4. CSS の `192` を外す(`src/index.css` 3 か所)

今は縦横比 192:56 を直書きしているので、片手(85:56)だと図が縦長に潰れるか余白が出る。

- `FingerMissView` が `.finger-strip` に `--finger-strip-aspect: SVG_W / SVG_H` を
  インラインの CSS 変数として出す
- CSS 側は `.finger-strip { --finger-strip-aspect: 3.4286 }` を既定値として持ち、
  3 か所を次に書き換える:
  - 既定: `max-width: calc(56px * var(--finger-strip-aspect))`(両手なら今までと同じ 192px)
  - 800px クエリ: `min(100%, calc(16dvh * var(--finger-strip-aspect)))`
  - 1600px クエリ: `min(100%, calc(22dvh * var(--finger-strip-aspect)))`

**`max-height` を使ってはいけない**(preserveAspectRatio の余白ができるだけで図は大きくならない。
LESSONS / 既存コメントのとおり)。

### 5. `PracticeScreen` から渡す

`const handsToShow = visibleHands(song, settings.targetHands);` を作り、
下の帯と右の列、**2 か所とも**同じ値を渡す(片方だけ直すと画面幅で表示が変わる)。

### 6. テスト

`tests/components/fingerMiss.test.ts` に `visibleHands` の分を追加:

- 両手の曲 + both → `["L","R"]`
- 右手だけの曲 + both → `["R"]`
- 両手の曲 + targetHands "R" → `["R"]`
- 右手だけの曲 + targetHands "L" → `["R"]`(空にならず曲の手に戻る)
- song が null → `["L","R"]`

## 大きさについて(変えない。理由を残す)

左手を消しても**右手の指は大きくならない**。
図の大きさは「帯の高さ予算(22dvh)」で決まっていて、幅は余っているため
(実測 1920x1080: 図 815x238、使える幅は約 1250px)。
左手を消すと図が横に短くなるだけで、指の大きさは同じ。

指を大きくするには帯を高くする必要があり、その分だけ楽譜が縮む(P18 で楽譜優先にしたばかり)。
**今回はやらない。** 必要になったら別の作業単位にする。

## 完了条件

1. `npm run test` 通過(件数が増えている)/ `npx tsc --noEmit` / `npm run build` 通過
2. 1920x1080 で「ロング ロング アゴー」を選ぶと、図に**右手だけ**が出る
3. 同じ画面で「かっこう」を選ぶと、図に**左手と右手**が出る(今までどおり)
4. 曲を切り替えても**帯の高さが変わらない**(実測 247px のまま)。
   楽譜の枠の高さも変わらない(実測 423px のまま)
5. 片手のとき、図が潰れたり余白(letterbox)が出たりしない
   = SVG の表示縦横比が viewBox の比(85:56 ≒ 1.52)と ±5% 以内
6. 960x600(縦の狭い横持ち)で `#root` が 600px 以下のまま
7. 設定で「判定対象の手」を右手のみにすると、両手の曲でも右手だけになる
8. 記録のみタブは今までどおり図を出さない(F-13)
