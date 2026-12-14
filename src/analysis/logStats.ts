// 判定ログ(F-06 で保存した JSON)の集計。評価実験の分析に使う。
//
// 【このファイルの役割】
// 保存済みの JSON を 1 試行 = 1 行の数値にする。ファイルの読み書きはしない(CLI 側の仕事)。
// 卒業論文の数字がここで決まるので、数え方はすべてユニットテストで固定している。
//
// 【重要な実装の制約】相対 import は `import type` だけにすること。
// CLI(tools/aggregate-logs.mjs)は Node の型ストリップでこの .ts を直接読み込む。
// 型だけの import はコンパイル時に消えるので動くが、**値を相対パスで import すると
// ERR_MODULE_NOT_FOUND で CLI だけが落ちる**(アプリと vitest は Vite が解決するので気付けない)。
// そのため、判定不能率の閾値などの定数もこのファイルの中に置いている。

import type { JudgmentEntry } from "../core/types";

/** 右手の判定不能率がこれを超えたら警告を出す(分析から外すかの判断材料) */
const HIGH_UNDETERMINED_RATE = 0.3;

/** 参加者 ID の書式: 参加者-曲と条件-試行(例 P01-Aon-pre) */
// 参加者 ID の形(2026-12-14 の設計変更後)。台本・記録用紙と揃えること。
//   調査 1  P01-fingers
//   調査 2  P01-scale-060 / -120 / -180 / -240
//   調査 3  P01-song-lla / P01-song-aug
//   弾き直したときは末尾に -r2(例 P01-fingers-r2)
//
// テンポと曲を列挙しているのは、打ち間違い(P01-scale-100 など)を
// idFormat の警告で拾うため。テンポを変えたらここも直す
const ID_PATTERN =
  /^(P\d{2})-(fingers|scale-(?:060|120|180|240)|song-(?:lla|aug))(?:-r(\d))?$/;

/**
 * 警告の種類。自由文にせず固定のコードにする
 * (CSV で並べ替え・絞り込みができるように。日本語の説明は CLI が画面に出す)
 */
export type WarningCode =
  | "highUndetermined" // 右手の判定不能率が高い
  | "noRightData" // 右手の判定が 1 件も無い(主指標が出せない)
  | "undeterminedAsMiss" // 「判定不能をミス扱い」の設定で取られている
  | "noCamera" // カメラ未起動で運指判定できなかった打鍵がある
  | "targetHandsNotBoth" // 判定対象の手が「両手」でない
  | "feedbackOffInNormal" // 通常モードなのにフィードバック音が OFF(条件が成立していない)
  | "modeMismatch" // ID の条件と mode が食い違う(タブの取り違え)
  | "countsMismatch" // アプリ側の集計と数え直しが合わない
  | "selfCheckMismatch" // 行の内訳の合計がログ件数と合わない
  | "idFormat" // 参加者 ID が決めた書式になっていない
  | "legacyFormat" // mode / participantId の無い古い JSON
  | "possibleDuplicate" // 同じ試行を 2 回保存した疑い
  | "parseError" // JSON の形が違う
  | "noNotes"; // 打鍵が 1 つも無い

/** 警告コードの日本語の説明(CLI が画面に出す) */
export const WARNING_TEXT: Record<WarningCode, string> = {
  highUndetermined: "右手の判定不能率が高い(分析から外すか検討)",
  noRightData: "右手の判定が 1 件も無い(主指標が出せない)",
  undeterminedAsMiss: "「判定不能をミス扱い」の設定。他の試行と数え方が違う",
  noCamera: "カメラ未起動のまま弾いた打鍵がある(運指データが欠けている)",
  targetHandsNotBoth: "判定対象の手が「両手」になっていない",
  feedbackOffInNormal: "通常モードなのに音が OFF。アプリあり条件が成立していない",
  modeMismatch: "ID の条件とモードが食い違う(タブを取り違えた可能性)",
  countsMismatch: "アプリ側の集計と数え直しが合わない",
  selfCheckMismatch: "内訳の合計がログ件数と合わない",
  idFormat: "参加者 ID が決めた書式(P01-Aon-pre)になっていない",
  legacyFormat: "古い形式の JSON(モードや参加者 ID が無い)",
  possibleDuplicate: "同じ試行を 2 回保存した疑い",
  parseError: "JSON の形が違う(集計できない)",
  noNotes: "打鍵が 1 件も無い",
};

/** 1 試行ぶんの集計結果。CSV の 1 行に対応する */
export interface RunStats {
  // ---- 識別 ----
  file: string;
  /** 入力された参加者 ID をそのまま */
  participantIdRaw: string;
  /** ID を分解したもの(分解できなければ空文字) */
  participant: string;
  /** 調査の番号(1 = 指 1〜5 / 2 = 音階 / 3 = 曲) */
  survey: string;
  /** 調査 2 ならテンポ(060 など)、調査 3 なら曲(lla / aug)、調査 1 は空 */
  variant: string;
  /** 弾き直したときの回数(-r2 の 2)。1 回で済んだら空 */
  retry: string;
  // ---- 条件 ----
  mode: string;
  songId: string;
  songTitle: string;
  exportedAt: string;
  finished: boolean | null;
  // ---- 主指標(右手)----
  rightJudged: number | null;
  rightMiss: number | null;
  rightMissRate: number | null;
  rightUndetermined: number | null;
  rightUndeterminedRate: number | null;
  // ---- 左手 ----
  leftJudged: number | null;
  leftMiss: number | null;
  leftMissRate: number | null;
  leftUndetermined: number | null;
  leftUndeterminedRate: number | null;
  // ---- 両手あわせて ----
  fingerJudged: number | null;
  fingerMiss: number | null;
  fingerMissRate: number | null;
  fingerUndetermined: number | null;
  undeterminedRate: number | null;
  // ---- 内訳 ----
  fingerOk: number | null;
  /** 判定不能のうちミス扱いされた数(fingerUndetermined の部分集合。足し算しないこと) */
  undeterminedTreatedAsMiss: number | null;
  fingerSkipped: number | null;
  fingerNotApplicable: number | null;
  duplicateIgnored: number | null;
  // ---- 運指判定をしなかった理由 ----
  noCameraSkipped: number | null;
  handNotTargetSkipped: number | null;
  noFingerSkipped: number | null;
  // ---- 判定不能の理由 ----
  undetHandNotDetected: number | null;
  undetTooFar: number | null;
  undetAmbiguous: number | null;
  // ---- 進み具合 ----
  totalNoteOns: number | null;
  noteMisses: number | null;
  lastEventIndex: number | null;
  skippedEventCount: number | null;
  // ---- 時間 ----
  /** 最初と最後の打鍵の差(秒)。※ 一時停止中も進むので参考値 */
  durationSec: number | null;
  // ---- 設定のスナップショット ----
  set_undeterminedAsMiss: boolean | null;
  set_targetHands: string;
  set_feedbackEnabled: boolean | null;
  set_clickOnCorrect: boolean | null;
  set_feedbackVolume: number | null;
  // ---- アプリ側の集計(照合用) ----
  counts_totalNoteOns: number | null;
  counts_noteMisses: number | null;
  counts_fingerMisses: number | null;
  counts_undetermined: number | null;
  // ---- 警告 ----
  /** WarningCode を ";" でつないだもの */
  warnings: string;
}

/** CSV の列の順番(ヘッダ行にもなる) */
export const CSV_COLUMNS: readonly (keyof RunStats)[] = [
  "file",
  "participantIdRaw",
  "participant",
  "survey",
  "variant",
  "retry",
  "mode",
  "songId",
  "songTitle",
  "exportedAt",
  "finished",
  "rightJudged",
  "rightMiss",
  "rightMissRate",
  "rightUndetermined",
  "rightUndeterminedRate",
  "leftJudged",
  "leftMiss",
  "leftMissRate",
  "leftUndetermined",
  "leftUndeterminedRate",
  "fingerJudged",
  "fingerMiss",
  "fingerMissRate",
  "fingerUndetermined",
  "undeterminedRate",
  "fingerOk",
  "undeterminedTreatedAsMiss",
  "fingerSkipped",
  "fingerNotApplicable",
  "duplicateIgnored",
  "noCameraSkipped",
  "handNotTargetSkipped",
  "noFingerSkipped",
  "undetHandNotDetected",
  "undetTooFar",
  "undetAmbiguous",
  "totalNoteOns",
  "noteMisses",
  "lastEventIndex",
  "skippedEventCount",
  "durationSec",
  "set_undeterminedAsMiss",
  "set_targetHands",
  "set_feedbackEnabled",
  "set_clickOnCorrect",
  "set_feedbackVolume",
  "counts_totalNoteOns",
  "counts_noteMisses",
  "counts_fingerMisses",
  "counts_undetermined",
  "warnings",
];

/** 比率を出す。分母 0 なら null(0 除算にしない)。小数 4 桁に丸める */
function rate(numerator: number, denominator: number): number | null {
  if (denominator === 0) return null;
  return Math.round((numerator / denominator) * 10000) / 10000;
}

/** 集計できなかったときの行(1 ファイル 1 行の対応を崩さないため、空の行を返す) */
function emptyStats(file: string, warnings: WarningCode[], raw = ""): RunStats {
  const empty = {} as Record<string, unknown>;
  for (const key of CSV_COLUMNS) empty[key] = null;
  return {
    ...(empty as unknown as RunStats),
    file,
    participantIdRaw: raw,
    participant: "",
    survey: "",
    variant: "",
    retry: "",
    mode: "",
    songId: "",
    songTitle: "",
    exportedAt: "",
    set_targetHands: "",
    warnings: warnings.join(";"),
  };
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null;
}

/**
 * 1 試行ぶんを数える。**例外を投げない**。
 * JSON の形が違うときは、指標を空欄にして warnings に "parseError" を入れた行を返す。
 *
 * 【役割分担】JSON として読めない(構文が壊れている)ファイルは CLI 側でスキップして報告する。
 * 読めたが形が違うものはここで "parseError" の行にする。
 */
export function computeRunStats(json: unknown, fileName: string): RunStats {
  if (!isRecord(json) || !Array.isArray(json.log)) {
    return emptyStats(fileName, ["parseError"]);
  }
  const warnings: WarningCode[] = [];
  const log = json.log as JudgmentEntry[];

  // ---- 参加者 ID の分解 ----
  const rawId = typeof json.participantId === "string" ? json.participantId : "";
  const matched = ID_PATTERN.exec(rawId.trim());
  const participant = matched ? matched[1] : "";
  const task = matched ? matched[2] : "";
  // 調査の番号(1 / 2 / 3)。混同行列は調査 1 からしか作らないので、ここで分けておく
  const survey = task.startsWith("fingers")
    ? "1"
    : task.startsWith("scale")
      ? "2"
      : task.startsWith("song")
        ? "3"
        : "";
  // 調査 2 ならテンポ(060 など)、調査 3 なら曲(lla / aug)、調査 1 は空
  const variant = task.includes("-") ? task.slice(task.indexOf("-") + 1) : "";
  const retry = matched && matched[3] !== undefined ? matched[3] : "";
  if (!matched) warnings.push("idFormat");

  // ---- モード・設定 ----
  const mode = typeof json.mode === "string" ? json.mode : "";
  if (mode === "" || typeof json.participantId !== "string") {
    warnings.push("legacyFormat");
  }
  const settings = isRecord(json.settings) ? json.settings : {};
  const undeterminedAsMiss =
    typeof settings.undeterminedAsMiss === "boolean" ? settings.undeterminedAsMiss : null;
  const targetHands = typeof settings.targetHands === "string" ? settings.targetHands : "";
  const feedbackEnabled =
    typeof settings.feedbackEnabled === "boolean" ? settings.feedbackEnabled : null;

  if (undeterminedAsMiss === true) warnings.push("undeterminedAsMiss");
  if (targetHands !== "" && targetHands !== "both") warnings.push("targetHandsNotBoth");
  if (mode === "normal" && feedbackEnabled === false) warnings.push("feedbackOffInNormal");

  // ID の調査番号と mode が合っているか(当日のタブ取り違えを後から見つける)
  //   調査 1・2 → 記録のみ(測定中にビープや判定の文字で弾き方が変わらないように)
  //   調査 3    → 練習(アプリありで弾いてもらうため)
  if (matched) {
    const expected = survey === "3" ? "normal" : "recordOnly";
    if (mode !== expected) warnings.push("modeMismatch");
  }

  // ---- ログを 1 打鍵ずつ数える ----
  let fingerOk = 0;
  let fingerMiss = 0;
  let fingerUndetermined = 0;
  let undeterminedTreatedAsMiss = 0;
  let fingerSkipped = 0;
  let fingerNotApplicable = 0;
  let noteMisses = 0;
  let duplicateIgnored = 0;
  let noCameraSkipped = 0;
  let handNotTargetSkipped = 0;
  let noFingerSkipped = 0;
  let undetHandNotDetected = 0;
  let undetTooFar = 0;
  let undetAmbiguous = 0;
  const right = { judged: 0, miss: 0, undetermined: 0 };
  const left = { judged: 0, miss: 0, undetermined: 0 };
  // 弾き飛ばしで未演奏になったイベント。重なることがあるので Set で合併する
  const skippedEvents = new Set<number>();
  let lastEventIndex: number | null = null;

  for (const entry of log) {
    if (!isRecord(entry)) continue;
    const sound = entry.soundResult;
    const fingering = entry.fingering;

    if (typeof entry.eventIndex === "number") {
      lastEventIndex = Math.max(lastEventIndex ?? entry.eventIndex, entry.eventIndex);
    }

    // 音判定の側(運指判定の対象外になる打鍵を押さえる)
    if (sound.type === "wrongNote" || sound.type === "skipJump") {
      noteMisses++;
    } else if (sound.type === "duplicateIgnored") {
      duplicateIgnored++;
    } else if (sound.type === "finished" && sound.skippedEventIndices) {
      // 救済ジャンプで最後まで到達した場合も音ミス 1 回として数える(仕様書 7.1)
      noteMisses++;
    }
    if (sound.type === "skipJump") {
      for (const i of sound.skippedEventIndices) skippedEvents.add(i);
    } else if (sound.type === "finished" && sound.skippedEventIndices) {
      for (const i of sound.skippedEventIndices) skippedEvents.add(i);
    }

    // この打鍵がどちらの手だったか。
    // 運指判定(ok / miss / undetermined)は音が正解の打鍵でしか起きないので、
    // soundResult.note.hand から必ず取れる(expectedNotes は和音で複数あるので使わない)
    const hand =
      sound.type === "correct" || sound.type === "finished" ? sound.note.hand : null;
    const side = hand === "R" ? right : hand === "L" ? left : null;

    switch (fingering.kind) {
      case "ok":
        fingerOk++;
        if (side) side.judged++;
        break;
      case "miss":
        fingerMiss++;
        if (side) {
          side.judged++;
          side.miss++;
        }
        break;
      case "undetermined":
        fingerUndetermined++;
        if (fingering.treatedAsMiss) undeterminedTreatedAsMiss++;
        if (side) side.undetermined++;
        if (fingering.reason === "handNotDetected") undetHandNotDetected++;
        else if (fingering.reason === "tooFar") undetTooFar++;
        else if (fingering.reason === "ambiguous") undetAmbiguous++;
        break;
      case "skipped":
        fingerSkipped++;
        if (fingering.reason === "noCamera") noCameraSkipped++;
        else if (fingering.reason === "handNotTarget") handNotTargetSkipped++;
        else if (fingering.reason === "noFinger") noFingerSkipped++;
        break;
      case "notApplicable":
        fingerNotApplicable++;
        break;
    }
  }

  const fingerJudged = fingerOk + fingerMiss;

  if (log.length === 0) warnings.push("noNotes");
  if (noCameraSkipped > 0) warnings.push("noCamera");
  if (right.judged + right.undetermined === 0) {
    // 右手が 1 打鍵も判定されていない。主指標が出せないので、必ず警告する
    // (比率が空欄になるため、これが無いと「最も不良な試行」が無警告に見えてしまう)
    if (log.length > 0) warnings.push("noRightData");
  } else {
    const r = rate(right.undetermined, right.judged + right.undetermined);
    if (r !== null && r > HIGH_UNDETERMINED_RATE) warnings.push("highUndetermined");
  }

  // ---- 自己検算 ----
  const breakdown =
    fingerOk + fingerMiss + fingerUndetermined + fingerSkipped + fingerNotApplicable;
  if (breakdown !== log.length || fingerNotApplicable !== noteMisses + duplicateIgnored) {
    warnings.push("selfCheckMismatch");
  }
  const counts = isRecord(json.counts) ? json.counts : {};
  const cTotal = typeof counts.totalNoteOns === "number" ? counts.totalNoteOns : null;
  const cNote = typeof counts.noteMisses === "number" ? counts.noteMisses : null;
  const cFinger = typeof counts.fingerMisses === "number" ? counts.fingerMisses : null;
  const cUndet = typeof counts.undetermined === "number" ? counts.undetermined : null;
  if (
    (cTotal !== null && cTotal !== log.length) ||
    (cNote !== null && cNote !== noteMisses) ||
    (cFinger !== null && cFinger !== fingerMiss + undeterminedTreatedAsMiss) ||
    (cUndet !== null && cUndet !== fingerUndetermined)
  ) {
    warnings.push("countsMismatch");
  }

  // ---- 時間(※ 一時停止中も進むので参考値)----
  const times = log
    .filter(isRecord)
    .map((e) => e.timestampMs)
    .filter((t): t is number => typeof t === "number");
  const durationSec =
    times.length === 0
      ? null
      : Math.round((times[times.length - 1] - times[0]) / 100) / 10;

  return {
    file: fileName,
    participantIdRaw: rawId,
    participant,
    survey,
    variant,
    retry,
    mode,
    songId: typeof json.songId === "string" ? json.songId : "",
    songTitle: typeof json.songTitle === "string" ? json.songTitle : "",
    exportedAt: typeof json.exportedAt === "string" ? json.exportedAt : "",
    finished: typeof json.finished === "boolean" ? json.finished : null,
    rightJudged: right.judged,
    rightMiss: right.miss,
    rightMissRate: rate(right.miss, right.judged),
    rightUndetermined: right.undetermined,
    rightUndeterminedRate: rate(right.undetermined, right.judged + right.undetermined),
    leftJudged: left.judged,
    leftMiss: left.miss,
    leftMissRate: rate(left.miss, left.judged),
    leftUndetermined: left.undetermined,
    leftUndeterminedRate: rate(left.undetermined, left.judged + left.undetermined),
    fingerJudged,
    fingerMiss,
    fingerMissRate: rate(fingerMiss, fingerJudged),
    fingerUndetermined,
    undeterminedRate: rate(fingerUndetermined, fingerJudged + fingerUndetermined),
    fingerOk,
    undeterminedTreatedAsMiss,
    fingerSkipped,
    fingerNotApplicable,
    duplicateIgnored,
    noCameraSkipped,
    handNotTargetSkipped,
    noFingerSkipped,
    undetHandNotDetected,
    undetTooFar,
    undetAmbiguous,
    totalNoteOns: log.length,
    noteMisses,
    lastEventIndex,
    skippedEventCount: skippedEvents.size,
    durationSec,
    set_undeterminedAsMiss: undeterminedAsMiss,
    set_targetHands: targetHands,
    set_feedbackEnabled: feedbackEnabled,
    set_clickOnCorrect:
      typeof settings.clickOnCorrect === "boolean" ? settings.clickOnCorrect : null,
    set_feedbackVolume:
      typeof settings.feedbackVolume === "number" ? settings.feedbackVolume : null,
    counts_totalNoteOns: cTotal,
    counts_noteMisses: cNote,
    counts_fingerMisses: cFinger,
    counts_undetermined: cUndet,
    warnings: warnings.join(";"),
  };
}

/**
 * 同じ試行を 2 回保存したものに警告を付ける。
 * 100 個のファイルを手で運ぶ運用では必ず起きるため。
 * 参加者 ID・曲・打鍵数・最初の打鍵時刻がすべて同じなら「同じ試行」とみなす。
 */
export function markDuplicates(rows: readonly RunStats[]): RunStats[] {
  const seen = new Map<string, number>();
  const keyOf = (r: RunStats) =>
    [r.participantIdRaw, r.songId, r.totalNoteOns, r.durationSec].join("|");
  for (const r of rows) {
    const k = keyOf(r);
    seen.set(k, (seen.get(k) ?? 0) + 1);
  }
  return rows.map((r) => {
    if ((seen.get(keyOf(r)) ?? 0) < 2) return r;
    if (r.warnings.split(";").includes("possibleDuplicate")) return r;
    const warnings = r.warnings === "" ? "possibleDuplicate" : `${r.warnings};possibleDuplicate`;
    return { ...r, warnings };
  });
}

/** CSV の 1 つの値を書く(RFC4180。カンマ・引用符・改行を含む値はクォートする) */
export function escapeCsvField(value: unknown): string {
  if (value === null || value === undefined) return "";
  const text = String(value);
  if (/[",\r\n]/.test(text)) {
    return `"${text.replaceAll('"', '""')}"`;
  }
  return text;
}

/**
 * 集計結果を CSV の文字列にする(ファイルへの書き出しは CLI 側)。
 * ※ Excel で開くときは先頭に BOM が必要。付けるのは CLI の役目
 */
export function toCsv(rows: readonly RunStats[]): string {
  const lines = [CSV_COLUMNS.join(",")];
  for (const row of rows) {
    lines.push(CSV_COLUMNS.map((col) => escapeCsvField(row[col])).join(","));
  }
  return lines.join("\r\n") + "\r\n";
}
