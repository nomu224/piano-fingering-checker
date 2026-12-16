// 判定ログの集計(評価実験の分析)のユニットテスト。
// ここで決めた数え方がそのまま卒業論文の数字になるので、定義を固定する。
import { describe, expect, it } from "vitest";
import {
  computeRunStats,
  escapeCsvField,
  markDuplicates,
  toCsv,
  CSV_COLUMNS,
} from "../../src/analysis/logStats";
import type { FingerNumber, Hand, JudgmentEntry, Note } from "../../src/core/types";

const note = (hand: Hand, finger: FingerNumber = 1): Note => ({ midi: 60, finger, hand });

/** 判定ログ 1 件を作る(必要な部分だけ指定する) */
function entry(
  fingering: JudgmentEntry["fingering"],
  soundResult: JudgmentEntry["soundResult"],
  eventIndex = 0,
): JudgmentEntry {
  return {
    timestampMs: 0, // 後で connect() が振り直す
    playedMidi: 60,
    eventIndex,
    measure: 1,
    posInMeasure: 1,
    expectedNotes: [note("R")],
    soundResult,
    fingering,
    feedback: "none",
    finished: false,
  };
}

const correct = (hand: Hand = "R"): JudgmentEntry["soundResult"] => ({
  type: "correct",
  eventIndex: 0,
  note: note(hand),
  eventCompleted: true,
});

const estimated = (finger: FingerNumber) =>
  ({
    status: "estimated",
    finger,
    distanceSemitones: 0.1,
    marginSemitones: 0.5,
  }) as const;

// ---- 1 打鍵ぶんのログを作るショートカット ----
const ok = (hand: Hand = "R") =>
  entry({ kind: "ok", expectedFinger: 1, estimated: estimated(1) }, correct(hand));
const miss = (hand: Hand = "R") =>
  entry({ kind: "miss", expectedFinger: 1, estimated: estimated(3) }, correct(hand));
const undet = (
  reason: "handNotDetected" | "tooFar" | "ambiguous" = "tooFar",
  treatedAsMiss = false,
  hand: Hand = "R",
) => entry({ kind: "undetermined", expectedFinger: 1, reason, treatedAsMiss }, correct(hand));
const skipped = (reason: "noFinger" | "noCamera" | "handNotTarget") =>
  entry({ kind: "skipped", reason }, correct("R"));
const wrongNote = () =>
  entry({ kind: "notApplicable" }, { type: "wrongNote", eventIndex: 0, playedMidi: 61 });
const duplicate = () =>
  entry({ kind: "notApplicable" }, { type: "duplicateIgnored", eventIndex: 0, playedMidi: 60 });
const skipJump = (skippedEventIndices: number[]) =>
  entry(
    { kind: "notApplicable" },
    {
      type: "skipJump",
      playedMidi: 60,
      missEventIndex: 0,
      jumpedToEventIndex: 3,
      skippedEventIndices,
      note: note("R"),
    },
  );
const finishedWithSkips = (skippedEventIndices: number[]) =>
  entry(
    { kind: "notApplicable" },
    { type: "finished", eventIndex: 5, note: note("R"), skippedEventIndices },
  );

/** ログから、アプリ側が出すはずの集計を作る(食い違い警告が誤って出ないように) */
function countsOf(log: JudgmentEntry[]) {
  let noteMisses = 0;
  let fingerMisses = 0;
  let undetermined = 0;
  for (const e of log) {
    const s = e.soundResult;
    if (s.type === "wrongNote" || s.type === "skipJump") noteMisses++;
    if (s.type === "finished" && s.skippedEventIndices) noteMisses++;
    if (e.fingering.kind === "miss") fingerMisses++;
    if (e.fingering.kind === "undetermined") {
      undetermined++;
      if (e.fingering.treatedAsMiss) fingerMisses++;
    }
  }
  return { totalNoteOns: log.length, noteMisses, fingerMisses, undetermined };
}

/** 保存される JSON の形を作る */
function makeJson(
  log: JudgmentEntry[],
  over: Record<string, unknown> = {},
): Record<string, unknown> {
  // 打鍵の時刻を 1 秒おきに振る(所要時間のテスト用)
  const timed = log.map((e, i) => ({ ...e, timestampMs: 1000 + i * 1000 }));
  return {
    songId: "acc-fingers",
    songTitle: "調査 1 指 1〜5",
    exportedAt: "2026-11-29T01:00:00.000Z",
    mode: "recordOnly",
    participantId: "1",
    finished: true,
    settings: {
      feedbackEnabled: true,
      feedbackVolume: 0.3,
      clickOnCorrect: false,
      undeterminedAsMiss: false,
      targetHands: "both",
    },
    counts: countsOf(log),
    log: timed,
    ...over,
  };
}

const stats = (log: JudgmentEntry[], over: Record<string, unknown> = {}) =>
  computeRunStats(makeJson(log, over), "test.json");

const warningsOf = (log: JudgmentEntry[], over: Record<string, unknown> = {}) =>
  stats(log, over).warnings.split(";").filter((w) => w !== "");

describe("運指ミス率(主指標)の数え方", () => {
  it("OK 2・ミス 1 なら 1/3", () => {
    const s = stats([ok(), ok(), miss()]);
    expect(s.fingerJudged).toBe(3);
    expect(s.fingerMiss).toBe(1);
    expect(s.fingerMissRate).toBeCloseTo(1 / 3, 4);
  });

  it("判定不能は分母にも分子にも入らない(OK2・ミス1・判定不能3 でも 1/3)", () => {
    const s = stats([ok(), ok(), miss(), undet(), undet(), undet()]);
    expect(s.fingerJudged).toBe(3);
    expect(s.fingerMissRate).toBeCloseTo(1 / 3, 4);
    expect(s.fingerUndetermined).toBe(3);
  });

  it("音ミスで弾き直しても分母が増えない", () => {
    const s = stats([wrongNote(), wrongNote(), ok(), ok(), miss()]);
    expect(s.fingerJudged).toBe(3);
    expect(s.fingerMissRate).toBeCloseTo(1 / 3, 4);
    expect(s.noteMisses).toBe(2);
  });

  it("弾き飛ばし救済の打鍵は分母に入らない(音ミスとして数える)", () => {
    const s = stats([skipJump([0, 1]), ok(), miss()]);
    expect(s.fingerJudged).toBe(2);
    expect(s.noteMisses).toBe(1);
  });

  it("重複打鍵は分母にも音ミスにも入らない", () => {
    const s = stats([duplicate(), ok()]);
    expect(s.fingerJudged).toBe(1);
    expect(s.noteMisses).toBe(0);
    expect(s.duplicateIgnored).toBe(1);
  });

  it("運指判定をしなかった打鍵(判定対象外の手など)は分母に入らない", () => {
    const s = stats([skipped("handNotTarget"), skipped("noFinger"), ok()]);
    expect(s.fingerJudged).toBe(1);
    expect(s.fingerSkipped).toBe(2);
    expect(s.handNotTargetSkipped).toBe(1);
    expect(s.noFingerSkipped).toBe(1);
  });

  it("分母が 0 なら比率は null(0 で割らない)", () => {
    expect(stats([undet()]).fingerMissRate).toBeNull();
  });
});

describe("左右の手で分ける", () => {
  it("右手と左手を別々に数える", () => {
    const s = stats([ok("R"), miss("R"), ok("L"), ok("L"), miss("L")]);
    expect(s.rightJudged).toBe(2);
    expect(s.rightMiss).toBe(1);
    expect(s.rightMissRate).toBeCloseTo(0.5, 4);
    expect(s.leftJudged).toBe(3);
    expect(s.leftMiss).toBe(1);
    expect(s.leftMissRate).toBeCloseTo(1 / 3, 4);
  });

  it("判定不能も手ごとに分ける", () => {
    const s = stats([ok("R"), undet("tooFar", false, "R"), undet("tooFar", false, "L")]);
    expect(s.rightUndetermined).toBe(1);
    expect(s.rightUndeterminedRate).toBeCloseTo(0.5, 4);
    expect(s.leftUndetermined).toBe(1);
  });
});

describe("判定不能・スキップの内訳", () => {
  it("判定不能の理由を 3 種に分けて数える", () => {
    const s = stats([undet("handNotDetected"), undet("tooFar"), undet("ambiguous"), undet("tooFar")]);
    expect(s.undetHandNotDetected).toBe(1);
    expect(s.undetTooFar).toBe(2);
    expect(s.undetAmbiguous).toBe(1);
  });

  it("ミス扱いされた判定不能を別に数える(足し算で二重に数えないため)", () => {
    const s = stats([undet("tooFar", true), undet("tooFar", false)], {
      settings: { undeterminedAsMiss: true, targetHands: "both", feedbackEnabled: true },
    });
    expect(s.fingerUndetermined).toBe(2);
    expect(s.undeterminedTreatedAsMiss).toBe(1);
    expect(s.fingerMiss).toBe(0);
  });

  it("カメラ未起動のスキップを数える", () => {
    const s = stats([skipped("noCamera"), skipped("noCamera"), ok()]);
    expect(s.noCameraSkipped).toBe(2);
  });
});

describe("進み具合", () => {
  it("最後に到達したイベント番号を出す", () => {
    const log = [ok(), ok(), ok()].map((e, i) => ({ ...e, eventIndex: i * 2 }));
    expect(stats(log).lastEventIndex).toBe(4);
  });

  it("弾き飛ばしたイベントが重なっても二重に数えない", () => {
    // 0,1,2 と 1,2,3 が重なる → 合併して 4 個
    const s = stats([skipJump([0, 1, 2]), finishedWithSkips([1, 2, 3])]);
    expect(s.skippedEventCount).toBe(4);
    expect(s.noteMisses).toBe(2);
  });

  it("所要時間は最初と最後の打鍵の差。打鍵が無ければ null", () => {
    expect(stats([ok(), ok(), ok()]).durationSec).toBe(2);
    expect(stats([]).durationSec).toBeNull();
  });
});

describe("条件と設定", () => {
  it("参加者 ID は番号だけ。桁をそろえて P01 の形にする", () => {
    const s = stats([ok()], { participantId: "7", songId: "acc-scale", mode: "recordOnly" });
    expect(s.participant).toBe("P07");
    expect(s.participantIdRaw).toBe("7");
    expect(s.warnings).not.toContain("idFormat");
  });

  it("2 桁の番号もそのまま読む(通し練習の 99)", () => {
    expect(stats([ok()], { participantId: "99", songId: "acc-fingers" }).participant).toBe("P99");
  });

  // ID に調査の種類を入れるのをやめたので、曲 ID が唯一の手がかりになる。
  // ここが狂うと、調査 2 の試行が調査 1 として集計されてしまう
  it("調査の番号は曲 ID から決める", () => {
    expect(stats([ok()], { songId: "acc-fingers" }).survey).toBe("1");
    expect(stats([ok()], { songId: "acc-scale" }).survey).toBe("2");
    expect(stats([ok()], { songId: "long-long-ago", mode: "normal" }).survey).toBe("3");
    expect(stats([ok()], { songId: "augustin", mode: "normal" }).survey).toBe("3");
  });

  it("調査 1・2 は variant が空、調査 3 は曲が入る", () => {
    expect(stats([ok()], { songId: "acc-fingers" }).variant).toBe("");
    expect(stats([ok()], { songId: "acc-scale" }).variant).toBe("");
    expect(stats([ok()], { songId: "long-long-ago", mode: "normal" }).variant).toBe("lla");
    expect(stats([ok()], { songId: "augustin", mode: "normal" }).variant).toBe("aug");
  });

  it("実験で使わない曲は調査の番号が空になる(取り違えに気付けるように)", () => {
    expect(stats([ok()], { songId: "kakkou" }).survey).toBe("");
  });

  // テンポを打ち間違えると、集計で別の条件として並んでしまい気付きにくい。
  // ID_PATTERN がテンポを列挙しているのはこれを拾うため
  // 手順書は「番号だけ」としているが、P01 と書いても同じ人を指す。
  // 意味が一つに決まる書き方を弾くと、全試行に警告が付いて本当の問題が埋もれる
  it("P を付けても、0 で詰めても同じ参加者として読む", () => {
    for (const id of ["1", "01", "P1", "P01", "p01"]) {
      const s = stats([ok()], { participantId: id, songId: "acc-fingers" });
      expect(s.participant, id).toBe("P01");
      expect(s.warnings, id).not.toContain("idFormat");
    }
  });

  it("意味が決まらない ID は警告を出す", () => {
    for (const bad of ["P01-fingers", "ゆい", "1a", "100", "", "PP1"]) {
      expect(warningsOf([ok()], { participantId: bad, songId: "acc-scale" }), bad)
        .toContain("idFormat");
    }
  });

  it("書式が違う ID は警告を出し、生の文字列を残す", () => {
    const s = stats([ok()], { participantId: "たなか" });
    expect(s.participantIdRaw).toBe("たなか");
    expect(s.participant).toBe("");
    expect(warningsOf([ok()], { participantId: "たなか" })).toContain("idFormat");
  });

  it("設定をそのまま列に出す", () => {
    const s = stats([ok()]);
    expect(s.set_targetHands).toBe("both");
    expect(s.set_feedbackEnabled).toBe(true);
    expect(s.set_undeterminedAsMiss).toBe(false);
    expect(s.mode).toBe("recordOnly");
  });
});

describe("警告", () => {
  it("右手の判定不能率が 0.3 を超えると highUndetermined", () => {
    // 右手: OK2 + 判定不能2 → 0.5
    expect(warningsOf([ok("R"), ok("R"), undet("tooFar", false, "R"), undet("tooFar", false, "R")]))
      .toContain("highUndetermined");
  });

  it("右手の判定が 1 件も無ければ noRightData(主指標が出せないため必ず出す)", () => {
    const w = warningsOf([ok("L"), miss("L")]);
    expect(w).toContain("noRightData");
    expect(stats([ok("L")]).rightMissRate).toBeNull();
  });

  it("カメラ未起動の打鍵があれば noCamera", () => {
    expect(warningsOf([skipped("noCamera"), ok()])).toContain("noCamera");
  });

  it("「判定不能をミス扱い」の設定なら undeterminedAsMiss", () => {
    const over = {
      settings: { undeterminedAsMiss: true, targetHands: "both", feedbackEnabled: true },
    };
    expect(warningsOf([ok()], over)).toContain("undeterminedAsMiss");
  });

  it("判定対象の手が両手でなければ targetHandsNotBoth", () => {
    const over = {
      settings: { undeterminedAsMiss: false, targetHands: "R", feedbackEnabled: true },
    };
    expect(warningsOf([ok()], over)).toContain("targetHandsNotBoth");
  });

  it("通常モードなのに音が OFF なら feedbackOffInNormal(条件が成立していない)", () => {
    const over = {
      mode: "normal",
      participantId: "P01-song-lla",
      settings: { undeterminedAsMiss: false, targetHands: "both", feedbackEnabled: false },
    };
    expect(warningsOf([ok()], over)).toContain("feedbackOffInNormal");
  });

  it("曲とモードが食い違えば modeMismatch(タブの取り違え)", () => {
    // 調査 1・2 は「記録のみ」タブ。練習タブで取っていたら取り違え
    expect(warningsOf([ok()], { songId: "acc-fingers", mode: "normal" }))
      .toContain("modeMismatch");
    expect(warningsOf([ok()], { songId: "acc-scale", mode: "normal" }))
      .toContain("modeMismatch");
    expect(warningsOf([ok()], { songId: "acc-fingers", mode: "recordOnly" }))
      .not.toContain("modeMismatch");
    // 調査 3 は「練習」タブ。記録のみで取っていたら取り違え
    expect(warningsOf([ok()], { songId: "long-long-ago", mode: "recordOnly" }))
      .toContain("modeMismatch");
    expect(warningsOf([ok()], { songId: "long-long-ago", mode: "normal" }))
      .not.toContain("modeMismatch");
  });

  it("アプリ側の集計と合わなければ countsMismatch", () => {
    const over = { counts: { totalNoteOns: 99, noteMisses: 0, fingerMisses: 0, undetermined: 0 } };
    expect(warningsOf([ok()], over)).toContain("countsMismatch");
  });

  it("古い形式(mode・参加者 ID が無い)なら legacyFormat でモードは空欄", () => {
    const s = computeRunStats(
      { songId: "x", log: [], counts: { totalNoteOns: 0 } },
      "old.json",
    );
    expect(s.warnings).toContain("legacyFormat");
    expect(s.mode).toBe("");
  });

  it("打鍵が 1 件も無ければ noNotes", () => {
    expect(warningsOf([])).toContain("noNotes");
  });

  it("形の違う JSON では例外を投げず parseError の行を 1 行返す", () => {
    for (const bad of [null, 42, "文字列", {}, { log: "配列ではない" }]) {
      const s = computeRunStats(bad, "broken.json");
      expect(s.warnings).toBe("parseError");
      expect(s.file).toBe("broken.json");
      expect(s.fingerMissRate).toBeNull();
    }
  });

  it("正常な試行では警告が出ない", () => {
    expect(warningsOf([ok(), ok(), miss()])).toEqual([]);
  });
});

describe("markDuplicates", () => {
  it("同じ試行を 2 回保存したものに印を付ける", () => {
    const a = stats([ok(), miss()]);
    const b = { ...stats([ok(), miss()]), file: "copy.json" };
    const c = stats([ok()], { participantId: "P02-fingers" });
    const marked = markDuplicates([a, b, c]);
    expect(marked[0].warnings).toContain("possibleDuplicate");
    expect(marked[1].warnings).toContain("possibleDuplicate");
    expect(marked[2].warnings).not.toContain("possibleDuplicate");
  });
});

describe("CSV の書き出し", () => {
  it("カンマ・引用符・改行を含む値をクォートする", () => {
    expect(escapeCsvField("ふつう")).toBe("ふつう");
    expect(escapeCsvField("かっこう, 第2番")).toBe('"かっこう, 第2番"');
    expect(escapeCsvField('引用"符')).toBe('"引用""符"');
    expect(escapeCsvField("改行\n入り")).toBe('"改行\n入り"');
    expect(escapeCsvField(null)).toBe("");
  });

  it("ヘッダと行数が合う", () => {
    const csv = toCsv([stats([ok()]), stats([miss()])]);
    const lines = csv.trimEnd().split("\r\n");
    expect(lines).toHaveLength(3);
    expect(lines[0].split(",")).toHaveLength(CSV_COLUMNS.length);
  });

  it("曲名にカンマが入っても列がずれない", () => {
    const s = stats([ok()], { songTitle: "かっこう, 練習用" });
    const line = toCsv([s]).trimEnd().split("\r\n")[1];
    expect(line).toContain('"かっこう, 練習用"');
    // クォート内のカンマを除いて数えると列数が合う
    const fields = line.match(/("([^"]|"")*"|[^,]*)(,|$)/g);
    expect(fields).not.toBeNull();
  });
});

describe("実測テンポ", () => {
  // 指示したテンポどおりに弾けるとは限らないので、実際の速さを打鍵の時刻から出す。
  // 調査 2(音階を 4 つの速さで弾く)の分析はこの値を使う
  const at = (ms: number[]) =>
    computeRunStats(
      { ...makeJson([]), log: ms.map((t) => ({ ...ok(), timestampMs: t })) },
      "t.json",
    ).measuredBpm;

  it("打鍵の間隔から ♩=◯ を出す", () => {
    expect(at([0, 1000, 2000, 3000])).toBe(60); // 1 秒おき = ♩=60
    expect(at([0, 500, 1000, 1500])).toBe(120);
    expect(at([0, 250, 500, 750])).toBe(240);
  });

  it("途中で 1 回止まっても引きずられない(平均ではなく中央値)", () => {
    // 10 秒止まった 1 回が混ざっても、ほかが 0.5 秒おきなら ♩=120 のまま
    expect(at([0, 500, 1000, 11000, 11500, 12000])).toBe(120);
  });

  it("打鍵が少なすぎるときは null", () => {
    expect(at([0, 500])).toBeNull();
    expect(at([])).toBeNull();
  });
});

describe("二重保存の誤検知", () => {
  // 調査 2 は同じ曲を 8 回弾くので、近いテンポだと所要時間が一致する。
  // 2026-12-16 の 1 人目で ♩=187 と ♩=184 が誤検知された
  it("所要時間がたまたま同じでも、別の演奏なら二重保存にしない", () => {
    const perf = (start: number) =>
      computeRunStats(
        {
          ...makeJson([]),
          songId: "acc-scale",
          log: [ok(), ok(), ok()].map((e, i) => ({ ...e, timestampMs: start + i * 1000 })),
        },
        `t${start}.json`,
      );
    const marked = markDuplicates([perf(1000), perf(90000)]);
    expect(marked[0].durationSec).toBe(marked[1].durationSec); // 所要時間は同じ
    expect(marked[1].warnings).not.toContain("possibleDuplicate");
  });

  it("本当に同じ演奏を 2 回保存したら印を付ける", () => {
    const a = stats([ok(), ok()], { songId: "acc-scale" });
    const marked = markDuplicates([a, { ...a, file: "copy.json" }]);
    expect(marked[1].warnings).toContain("possibleDuplicate");
  });
});
