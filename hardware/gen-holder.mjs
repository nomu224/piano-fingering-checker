// ミラーホルダー(Osmo 方式)の形を作って STL と OpenSCAD を書き出すスクリプト
//
// 形はすべて「横(X)方向にまっすぐ押し出した板」の組み合わせで作る。
// そのため、断面(Y: タブレットから前方向 / Z: 上方向)の多角形と、
// X 方向の範囲だけで部品が決まる。
//
// 実行: node gen-holder.mjs

import { writeFileSync } from "node:fs";

// ===== 調整する数値(mm)=====
const P = {
  mirrorW: 35,      // 鏡の横幅
  mirrorH: 25,      // 鏡の縦(差し込む方向)。鏡を縦 2.5cm のものに替えたので 19 → 25
  mirrorT: 1.17,    // 鏡の厚み
  fit: 0.8,         // くぼみの左右・長さ方向の逃げ(印刷は小さめに出るため)
  fitDepth: 0.5,    // くぼみの深さの逃げ
  slot: 0.35,       // 溝のすき間

  wall: 3.5,        // 側壁の厚み(補強)
  backT: 3.5,       // 鏡の背板の厚み(補強)
  lipT: 1.2,        // 巻き込む爪の厚み
  lipW: 2.0,        // 巻き込む爪が鏡にかぶる幅

  tabletT: 6.9,     // タブレットの厚み
  padT: 0.4,        // タブレットとのすき間の余裕(すき間を 7.3mm にする)
  clipBack: 20,     // 背面アームの長さ
  claw: 8,          // 画面側の爪の長さ
  bridgeT: 2.5,     // 上辺にかぶせる橋の厚み

  camInset: 1,      // 上の辺からカメラ中心までの距離(実測値)
  earW: 9,          // 左右の「耳」の幅。ここに画面側の爪を置く。
                    // 鏡の横幅の外に爪を追い出すことで、鏡をカメラのすぐ前まで寄せられる
  mirrorAngle: 60,  // 画面の面に対する鏡の角度
  topGap: 1.0,      // 画面の面から鏡の上端までのすき間(タブレットに寄せる)
  topAbove: 1.5,    // カメラ中心から鏡の上端までの高さ
};

const deg = (d) => (d * Math.PI) / 180;

// ===== 断面の基準点 =====
const W = P.mirrorW + P.fit + 2 * P.wall + 2 * P.earW;
/** 鏡まわり(背板・側壁・くぼみ)の X 範囲。耳の内側 */
const MX0 = P.earW;
const MX1 = W - P.earW;                 // 全体の幅
const gap = P.tabletT + P.padT;                   // タブレットを挟むすき間
const screenY = P.wall + gap;                     // 画面の面の位置
const camZ = P.clipBack - P.camInset;             // カメラの高さ
const tilt = 90 - P.mirrorAngle;                  // 水平から測った鏡の傾き(60°→30°)

// 鏡の上端から下端へ向かうベクトル(前方向かつ下向き)
const dir = [Math.cos(deg(tilt)), -Math.sin(deg(tilt))];
// 鏡の面に垂直な向き(背板がある側)
const nrm = [Math.sin(deg(tilt)), Math.cos(deg(tilt))];

const top = [screenY + P.topGap, camZ + P.topAbove];
const bot = [top[0] + dir[0] * (P.mirrorH + P.fit), top[1] + dir[1] * (P.mirrorH + P.fit)];

/** 点 a を法線方向に o だけずらす */
const off = (a, o) => [a[0] + nrm[0] * o, a[1] + nrm[1] * o];

const slotT = P.mirrorT + P.slot;                 // 溝の高さ
const lipFace = -slotT;                           // 爪の内側の面
const lipOuter = -(slotT + P.lipT);               // 爪の外側の面

// ===== 部品(断面の多角形 + X 方向の範囲)=====
const parts = [
  { name: "背面アーム", x: [0, W], poly: [[0, 0], [P.wall, 0], [P.wall, P.clipBack], [0, P.clipBack]] },
  // 上辺の橋。中央は「タブレットの上まで」で止める。
  // 画面側へ張り出すと、カメラが上向きに見ている先にその前面が入り、映り込むため
  { name: "上辺の橋(中央・短い)", x: [0, W], poly: [[0, P.clipBack], [screenY, P.clipBack], [screenY, P.clipBack + P.bridgeT], [0, P.clipBack + P.bridgeT]] },
  // 爪を支える部分だけ、左右で画面側へ張り出す
  { name: "橋の張り出し(左)", x: [0, P.earW], poly: [[screenY, P.clipBack], [screenY + P.wall, P.clipBack], [screenY + P.wall, P.clipBack + P.bridgeT], [screenY, P.clipBack + P.bridgeT]] },
  { name: "橋の張り出し(右)", x: [W - P.earW, W], poly: [[screenY, P.clipBack], [screenY + P.wall, P.clipBack], [screenY + P.wall, P.clipBack + P.bridgeT], [screenY, P.clipBack + P.bridgeT]] },
  // 画面側の爪は左右 2 つに分ける。カメラが上端から 1mm しかないため、
  // 中央を塞ぐとカメラの視界をふさいでしまう
  { name: "画面側の爪(左)", x: [0, P.earW], poly: [[screenY, P.clipBack - P.claw], [screenY + P.wall, P.clipBack - P.claw], [screenY + P.wall, P.clipBack], [screenY, P.clipBack]] },
  { name: "画面側の爪(右)", x: [W - P.earW, W], poly: [[screenY, P.clipBack - P.claw], [screenY + P.wall, P.clipBack - P.claw], [screenY + P.wall, P.clipBack], [screenY, P.clipBack]] },
  { name: "鏡の背板", x: [MX0, MX1], poly: [top, bot, off(bot, P.backT), off(top, P.backT)] },
];

// 【重要】鏡は「浅いくぼみに置いて両面テープで留める」方式にする。
//
// 以前は爪(薄い板)で鏡を巻き込んでいたが、
// ・爪が宙に張り出すため印刷が崩れる
// ・差し込み口側は爪の端が支えられず、特に崩れやすい
// という問題が実機で出た。
// そこで、張り出す部分をすべてなくし、鏡の周りを「立ち上がった壁」だけで囲む。
// 壁は垂直に立つだけなので印刷が安定する。鏡は前から落とし込んで、裏に両面テープで留める。
const pocket = P.mirrorT + P.fitDepth;
// 下の壁(鏡が滑り落ちないための受け)は低くする。
// 高くすると、反射した光が壁に当たって視野が削られるため(verify.mjs で確認)
const stopH = 0.6; // くぼみの深さ(鏡がちょうど収まる)

// 左右の壁(どちらも全厚。前のように片側を削らない = 端が宙に浮かない)
for (const x0 of [MX0, MX1 - P.wall]) {
  parts.push({
    name: "側壁",
    x: [x0, x0 + P.wall],
    poly: [off(top, P.backT), off(bot, P.backT), off(bot, -pocket), off(top, -pocket)],
  });
}
// 上下の壁(全幅)
{
  const botIn = [bot[0] - dir[0] * P.lipW, bot[1] - dir[1] * P.lipW];
  parts.push({
    name: "下の壁",
    x: [MX0, MX1],
    poly: [off(bot, P.backT), off(botIn, P.backT), off(botIn, -stopH), off(bot, -stopH)],
  });
}

// クリップとトレーをつなぐ補強(全幅)。
// 下側の境界はカメラから鏡の上端へ向かう線にしてあるので、カメラの視界はふさがない。
parts.push({
  name: "補強(鏡の幅ぶん)",
  x: [MX0, MX1],
  poly: [[screenY, P.clipBack + P.bridgeT], off(top, P.backT), top, [screenY, camZ]],
});

// 確認用の鏡(別ファイル)
const mirrorPart = {
  name: "鏡",
  x: [MX0 + P.wall, MX0 + P.wall + P.mirrorW],
  poly: [top, bot, off(bot, -P.mirrorT), off(top, -P.mirrorT)],
};

// ===== STL の書き出し =====
function tri(a, b, c) {
  const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
  let n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
  const len = Math.hypot(...n) || 1;
  n = n.map((q) => q / len);
  const p = (q) => `${q[0].toFixed(4)} ${q[1].toFixed(4)} ${q[2].toFixed(4)}`;
  return `facet normal ${p(n)}\nouter loop\nvertex ${p(a)}\nvertex ${p(b)}\nvertex ${p(c)}\nendloop\nendfacet\n`;
}

/** 断面の多角形を X 方向に押し出して三角形にする */
function prism(poly, [x0, x1]) {
  const A = poly.map(([y, z]) => [x0, y, z]);
  const B = poly.map(([y, z]) => [x1, y, z]);
  let s = "";
  for (let i = 0; i < poly.length; i++) {
    const j = (i + 1) % poly.length;
    s += tri(A[i], A[j], B[j]) + tri(A[i], B[j], B[i]);
  }
  for (let i = 1; i < poly.length - 1; i++) {
    s += tri(A[0], A[i + 1], A[i]) + tri(B[0], B[i], B[i + 1]);
  }
  return s;
}

function writeStl(file, list, solidName) {
  let s = `solid ${solidName}\n`;
  for (const part of list) s += prism(part.poly, part.x);
  s += `endsolid ${solidName}\n`;
  writeFileSync(file, s);
  const facets = (s.match(/facet normal/g) || []).length;
  console.log(`${file}: ${facets} 面`);
}

writeStl("mirror-holder.stl", parts, "mirror_holder");
writeStl("mirror-dummy.stl", [mirrorPart], "mirror");

// ===== OpenSCAD(数値を直して使う用)=====
const fmt = (poly) => "[" + poly.map(([y, z]) => `[${y.toFixed(3)},${z.toFixed(3)}]`).join(",") + "]";
let scad = `// ミラーホルダー(Osmo 方式) — gen-holder.mjs が書き出したもの
// 断面を横方向に押し出した板の集合。寸法を変えるときは gen-holder.mjs の数値を直して作り直す。
//
// 鏡: ${P.mirrorW} x ${P.mirrorH} x ${P.mirrorT} mm / 角度: 画面に対して ${P.mirrorAngle} 度
// タブレットのすき間: ${gap} mm / カメラ位置: 上端から ${P.camInset} mm

module plate(poly, x0, x1) {
    translate([x0, 0, 0])
        rotate([0, 90, 0])
            linear_extrude(height = x1 - x0)
                polygon(points = [for (p = poly) [p[1], -p[0]]]);
}

union() {
`;
for (const part of parts) {
  scad += `    // ${part.name}\n    plate(${fmt(part.poly)}, ${part.x[0].toFixed(2)}, ${part.x[1].toFixed(2)});\n`;
}
scad += `}

// 確認用の鏡(印刷しない)
%plate(${fmt(mirrorPart.poly)}, ${mirrorPart.x[0].toFixed(2)}, ${mirrorPart.x[1].toFixed(2)});
`;
writeFileSync("mirror-holder.scad", scad);
writeFileSync("parts.json", JSON.stringify({P, W, screenY, camZ, gap, top, bot, dir, nrm, pocket: P.mirrorT + P.fitDepth, parts, mirrorPart}, null, 1));
console.log("mirror-holder.scad を書き出しました");

console.log(`全体の幅 ${W} mm / 鏡の上端 (y=${top[0].toFixed(1)}, z=${top[1].toFixed(1)}) / 下端 (y=${bot[0].toFixed(1)}, z=${bot[1].toFixed(1)})`);
// カメラから水平に出た光が鏡に当たる位置(画面の面からの距離)
const hitT = (top[1] - camZ) / Math.sin(deg(tilt));
const hitY = top[0] + dir[0] * hitT;
console.log(`カメラの正面から鏡までの距離 約 ${(hitY - screenY).toFixed(1)} mm(鏡の上端から ${hitT.toFixed(1)} mm の位置に当たる / 鏡の長さ ${P.mirrorH} mm)`);

const all = [...parts, mirrorPart];
const ys = all.flatMap((p) => p.poly.map((q) => q[0]));
const zs = all.flatMap((p) => p.poly.map((q) => q[1]));
console.log(`外形 X 0〜${W} / Y ${Math.min(...ys).toFixed(1)}〜${Math.max(...ys).toFixed(1)} / Z ${Math.min(...zs).toFixed(1)}〜${Math.max(...zs).toFixed(1)} mm`);
