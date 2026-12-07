// 楽譜(F-11)の拡大率を画面の大きさから決める
//
// 画面が大きいときだけ拡大率を上げる。1920×1200 のタブレットで音符が小さく、
// 楽譜の枠の中に大きな空白ができていたため。
//
// 【重要0】1 倍(BASE_ZOOM)が「今までの見え方」。
// ScoreView が拡大率を load の前に入れていて必ず 1 倍で描かれていたため、
// 小さい画面の見え方を変えないために既定は 1 にしてある。下げてはいけない。
//
// 【重要1】戻り値は段階値(量子化)にすること。ScoreView の描画 effect は依存が
// [musicXml, zoom] で、zoom が変わると innerHTML="" → load() → render() をやり直す。
// 連続値を返すと、Android の URL バー開閉や dvh の揺れ、打鍵ごとの再描画のたびに
// 楽譜が読み直されて点滅し、再読込中の打鍵を取りこぼす。
//
// 【重要2】下の LANDSCAPE_MIN_* は index.css の大画面用メディアクエリ
// `(orientation: landscape) and (min-width: 1200px) and (min-height: 700px)`
// と同じ値にすること。片方だけ直すと、レイアウトは小さい画面のままなのに
// 楽譜だけ大きくなる(例: 1200×1300 の縦長モニタ)。

/** 大画面レイアウトに切り替わる最小の幅(index.css の新クエリと一致させること) */
export const LANDSCAPE_MIN_WIDTH = 1200;
/** 大画面レイアウトに切り替わる最小の高さ(index.css の新クエリと一致させること) */
export const LANDSCAPE_MIN_HEIGHT = 700;

/** 既定の拡大率(小さい画面・縦持ち。今までと同じ見え方) */
export const BASE_ZOOM = 1;

/** 拡大率を上げる段階。上から順に判定する。
 *
 * 1200〜1600 の横持ちを増やさないのは、楽譜に使える高さが実測で約 100dvh - 400px しか
 * 無いため(1200x700 なら 300px)。ここで拡大すると枠からはみ出して中でスクロールし、
 * 一度に見える小節が減るだけで、かえって弾きにくくなる */
const STEPS: { minWidth: number; minHeight: number; zoom: number }[] = [
  { minWidth: 1600, minHeight: 1000, zoom: 1.4 },
];

/**
 * 画面の大きさから楽譜の拡大率を返す。
 * 大画面レイアウト(横長かつ 1200×700 以上)でないときは必ず BASE_ZOOM。
 */
export function scoreZoom(viewportWidth: number, viewportHeight: number): number {
  // index.css の新クエリと同じ条件。orientation: landscape は「幅 > 高さ」で判定する
  const isLandscape = viewportWidth > viewportHeight;
  if (
    !isLandscape ||
    viewportWidth < LANDSCAPE_MIN_WIDTH ||
    viewportHeight < LANDSCAPE_MIN_HEIGHT
  ) {
    return BASE_ZOOM;
  }
  for (const step of STEPS) {
    if (viewportWidth >= step.minWidth && viewportHeight >= step.minHeight) {
      return step.zoom;
    }
  }
  return BASE_ZOOM;
}
