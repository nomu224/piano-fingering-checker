// ミラーホルダーの幾何チェック
//
// カメラから出た光が鏡に届くか、途中で部品にぶつからないか、
// 反射したあとの光が部品にぶつからないかを計算で確かめる。
//
// 断面(Y: タブレットから前方向 / Z: 上方向)だけを見る。
// 部品はすべて X 方向に押し出した板なので、カメラの位置(幅の中央)を通る断面で判定できる。
//
// 実行: node verify.mjs

import { readFileSync } from "node:fs";

const g = JSON.parse(readFileSync("parts.json", "utf8"));
const { P, W, screenY, camZ, gap, top, bot, dir, nrm, pocket } = g;
const camX = W / 2;
const lens = [screenY, camZ];

/** 線分どうしの交点(媒介変数 t, u を返す。無ければ null) */
function segHit(p, r, a, b) {
  const s = [b[0] - a[0], b[1] - a[1]];
  const den = r[0] * s[1] - r[1] * s[0];
  if (Math.abs(den) < 1e-12) return null;
  const t = ((a[0] - p[0]) * s[1] - (a[1] - p[1]) * s[0]) / den;
  const u = ((a[0] - p[0]) * r[1] - (a[1] - p[1]) * r[0]) / den;
  if (t > 1e-6 && u >= -1e-9 && u <= 1 + 1e-9) return { t, u };
  return null;
}

/** 光線が部品(多角形)に当たる最短距離。当たらなければ Infinity */
function hitParts(p, r, { skip = [], atX = camX } = {}) {
  let best = Infinity, name = null;
  for (const part of g.parts) {
    if (skip.includes(part.name)) continue;
    if (atX < part.x[0] - 1e-9 || atX > part.x[1] + 1e-9) continue; // その断面に無い部品
    for (let i = 0; i < part.poly.length; i++) {
      const a = part.poly[i], b = part.poly[(i + 1) % part.poly.length];
      const h = segHit(p, r, a, b);
      if (h && h.t < best) { best = h.t; name = part.name; }
    }
  }
  return { dist: best, name };
}

const deg = (d) => (d * Math.PI) / 180;
const ray = (a) => [Math.cos(deg(a)), Math.sin(deg(a))];

console.log("=== 1. 鏡とくぼみの寸法 ===");
const pocketLen = Math.hypot(bot[0] - top[0], bot[1] - top[1]);
console.log(`鏡 ${P.mirrorW} x ${P.mirrorH} x ${P.mirrorT} mm`);
// くぼみの内側の幅は、左右の「耳」と側壁の両方を引いた値
const pocketW = W - 2 * P.earW - 2 * P.wall;
console.log(`くぼみ 幅 ${pocketW.toFixed(1)} / 長さ ${pocketLen.toFixed(1)} / 深さ ${pocket.toFixed(2)} mm`);
console.log(`逃げ 幅 +${(pocketW - P.mirrorW).toFixed(1)} / 長さ +${(pocketLen - P.mirrorH).toFixed(1)} / 深さ +${(pocket - P.mirrorT).toFixed(2)} mm`);

console.log("\n=== 2. カメラの視野が鏡に届くか(±25度で確認)===");
let blocked = 0, ok = 0;
for (let a = -25; a <= 25; a += 2.5) {
  const r = ray(a);
  // 鏡の面(top-bot の線分)との交点
  const m = segHit(lens, r, top, bot);
  const parts = hitParts(lens, r);
  if (!m) {
    console.log(`  ${a.toFixed(1).padStart(5)}度: 鏡に当たらない → ${parts.name ?? "何も無い(素通り)"}`);
    blocked++;
  } else if (parts.dist < m.t - 1e-6) {
    console.log(`  ${a.toFixed(1).padStart(5)}度: ★ ${parts.name} が手前で遮る`);
    blocked++;
  } else {
    ok++;
  }
}
console.log(`  → 鏡に届いた方向: ${ok} / ${ok + blocked}`);

console.log("\n=== 3. 反射した光が部品に当たらないか ===");
let refBlocked = 0, refOk = 0;
for (let a = -20; a <= 25; a += 2.5) {
  const r = ray(a);
  const m = segHit(lens, r, top, bot);
  if (!m) continue;
  const hit = [lens[0] + r[0] * m.t, lens[1] + r[1] * m.t];
  // 鏡で反射した向き(鏡の法線 nrm で反射)
  const dot = r[0] * nrm[0] + r[1] * nrm[1];
  const rr = [r[0] - 2 * dot * nrm[0], r[1] - 2 * dot * nrm[1]];
  const parts = hitParts(hit, rr);
  if (parts.dist < Infinity) {
    console.log(`  ${a.toFixed(1).padStart(5)}度 → 反射後に ★ ${parts.name} に当たる`);
    refBlocked++;
  } else {
    refOk++;
  }
}
console.log(`  → 遮られずに机へ届く方向: ${refOk} / ${refOk + refBlocked}`);

console.log("\n=== 4. タブレットとぶつからないか ===");
// タブレットが占める範囲: y = wall 〜 wall+gap, z = 0 〜 clipBack(上端)
const tb = { y0: P.wall, y1: P.wall + gap, z1: P.clipBack };
let clash = [];
for (const part of g.parts) {
  for (const [y, z] of part.poly) {
    if (y > tb.y0 + 1e-6 && y < tb.y1 - 1e-6 && z < tb.z1 - 1e-6) clash.push(`${part.name} (y=${y.toFixed(1)}, z=${z.toFixed(1)})`);
  }
}
console.log(clash.length ? `  ★ タブレットの中に入り込む部品: ${[...new Set(clash)].join(", ")}` : "  問題なし(すき間の中に部品は無い)");
const mirrorInTablet = [top, bot, [top[0] + nrm[0] * pocket, top[1] + nrm[1] * pocket]]
  .some(([y, z]) => y > tb.y0 && y < tb.y1 && z < tb.z1);
console.log(mirrorInTablet ? "  ★ 鏡がタブレットと干渉する" : `  鏡の上端は画面から ${(top[0] - tb.y1).toFixed(1)}mm 前、タブレット上端から ${(top[1] - tb.z1).toFixed(1)}mm 上`);

console.log("\n=== 5. 鏡をくぼみに入れられるか ===");
// 入れ方は「くぼみに垂直に落とし込む」。鏡の面に垂直な向き(-法線)に障害物が無いかを見る
const dropIn = [-nrm[0], -nrm[1]];
let worst = Infinity, worstName = null;
for (const f of [0.1, 0.3, 0.5, 0.7, 0.9]) {
  const pt = [top[0] + (bot[0] - top[0]) * f, top[1] + (bot[1] - top[1]) * f];
  const h = hitParts(pt, dropIn);
  if (h.dist < worst) { worst = h.dist; worstName = h.name; }
}
console.log(worst > 20
  ? "  問題なし(くぼみの正面は開いているので、鏡をそのまま置ける)"
  : `  ★ ${worstName} が ${worst.toFixed(1)}mm 先にある(鏡を入れる邪魔になるか要確認)`);
console.log("  ※ 横や上にスライドさせて入れることはできない(補強が通り道にあるため)");
