// 判定ログ(F-06 で保存した JSON)をまとめて CSV にするスクリプト。
// 評価実験では 1 人 10 試行 × 10 人 = 100 個の JSON ができるため、手作業では集計できない。
//
// 【集計ロジックはこのファイルには無い】
// 数え方は src/analysis/logStats.ts にあり、ユニットテストで固定している。
// このファイルは引数処理・ファイル IO・画面への報告だけを担当する CLI ラッパー。
// (依存の向きは tools/ → src/ の一方向)
//
// 使い方(README にも記載):
//   node tools/aggregate-logs.mjs <JSONの入ったフォルダ> [出力先.csv]
//   例: node tools/aggregate-logs.mjs ./experiment-logs ./results.csv
//
// ※ Node 22.18 以上が必要(TypeScript を直接 import するため。package.json の engines 参照)

import { readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
// 値の import なので .ts 拡張子まで明記する(Node の型ストリップの仕様)
import {
  computeRunStats,
  markDuplicates,
  toCsv,
  WARNING_TEXT,
} from "../src/analysis/logStats.ts";

/** フォルダ以下の .json を再帰的に集める(参加者ごとにフォルダを分ける運用にも対応) */
function findJsonFiles(dir) {
  const found = [];
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) {
      found.push(...findJsonFiles(path));
    } else if (name.toLowerCase().endsWith(".json")) {
      found.push(path);
    }
  }
  return found.sort();
}

/** 参加者 ID → 保存時刻 の順に並べる */
function compareRows(a, b) {
  const byId = a.participantIdRaw.localeCompare(b.participantIdRaw);
  if (byId !== 0) return byId;
  return a.exportedAt.localeCompare(b.exportedAt);
}

function main() {
  const [inputDir, outputArg] = process.argv.slice(2);
  if (!inputDir) {
    console.error("使い方: node tools/aggregate-logs.mjs <JSONの入ったフォルダ> [出力先.csv]");
    process.exit(1);
  }

  const dir = resolve(inputDir);
  let files;
  try {
    files = findJsonFiles(dir);
  } catch (e) {
    console.error(`フォルダを読めませんでした: ${dir}`);
    console.error(e.message);
    process.exit(1);
  }
  if (files.length === 0) {
    console.error(`JSON ファイルが見つかりません: ${dir}`);
    process.exit(1);
  }

  const rows = [];
  const unreadable = [];
  for (const path of files) {
    let json;
    try {
      // JSON として壊れているものはここでスキップ(形が違うだけのものは logStats が扱う)
      json = JSON.parse(readFileSync(path, "utf-8"));
    } catch (e) {
      unreadable.push({ path, reason: e.message });
      continue;
    }
    rows.push(computeRunStats(json, path.slice(dir.length + 1).replaceAll("\\", "/")));
  }

  const marked = markDuplicates(rows).sort(compareRows);
  const outPath = resolve(outputArg ?? join(dir, "results.csv"));
  // Excel で日本語が文字化けしないよう BOM を付ける
  writeFileSync(outPath, "﻿" + toCsv(marked), "utf-8");

  // ---- 画面への報告 ----
  console.log(`読み込んだファイル: ${marked.length} 件`);
  console.log(`書き出し先: ${outPath}`);

  if (unreadable.length > 0) {
    console.log(`\n【読めなかったファイル】${unreadable.length} 件`);
    for (const u of unreadable) console.log(`  - ${u.path}: ${u.reason}`);
  }

  const warned = marked.filter((r) => r.warnings !== "");
  if (warned.length === 0) {
    console.log("\n警告のある試行はありません。");
    return;
  }

  console.log(`\n【警告のある試行】${warned.length} 件`);
  for (const row of warned) {
    const codes = row.warnings.split(";");
    console.log(`  - ${row.file}（${row.participantIdRaw || "ID なし"}）`);
    for (const code of codes) {
      console.log(`      ${code}: ${WARNING_TEXT[code] ?? "(説明なし)"}`);
    }
  }
  console.log(
    "\n※ highUndetermined / noRightData / noCamera が付いた試行は、分析から外すか検討してください。",
  );
  console.log(
    "※ modeMismatch / feedbackOffInNormal は、実験当日にタブや設定を取り違えた可能性があります。",
  );
}

main();
