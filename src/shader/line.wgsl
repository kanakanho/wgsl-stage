// 光の線の描き方 (アピアランス・ぼかし・光彩)。stage と lines の両方のシェーダの先頭に連結して使う

// アピアランスの 1 項目 (params.ts の AppearanceLayer)
struct Layer {
  // rgb: 線の色, a: 不透明度
  color: vec4f,
  // rgb: 光彩 (内側) の色, a: 光彩の不透明度 (光彩なしなら 0)
  glowColor: vec4f,
  // x: ぼかし半径, y: 光彩のぼかし (どちらも線の太さに対する割合), z: 太さの倍率
  // w: 線の色を床の模様のグラデーションにするなら 1 (床の模様だけで使う)
  params: vec4f,
}

const MAX_LAYERS: i32 = 8;

// ゆっくり始まるイージングの曲線 (0〜1 → 0〜1)
// curve: 1 sine, 2 quad, 3 cubic, 4 quart, 5 expo
fn easeInCurve(curve: i32, x: f32) -> f32 {
  switch curve {
    case 1: { return 1.0 - cos(x * 1.57079633); }
    case 2: { return x * x; }
    case 3: { return x * x * x; }
    case 4: { return x * x * x * x; }
    case 5: { return select(exp2(10.0 * x - 10.0), 0.0, x <= 0.0); }
    default: { return x; }
  }
}

// イージング (0〜1 → 0〜1)。id は params.ts の EASINGS の順
// 0 は linear、そのあと曲線ごとに in / out / inOut の 3 つずつ並ぶ
fn ease(id: i32, x: f32) -> f32 {
  let t = clamp(x, 0.0, 1.0);
  if (id <= 0) {
    return t;
  }
  let curve = (id - 1) / 3 + 1;
  let kind = (id - 1) % 3; // 0: in, 1: out, 2: inOut
  if (kind == 0) {
    return easeInCurve(curve, t);
  }
  if (kind == 1) {
    return 1.0 - easeInCurve(curve, 1.0 - t);
  }
  if (t < 0.5) {
    return easeInCurve(curve, t * 2.0) * 0.5;
  }
  return 1.0 - easeInCurve(curve, 2.0 - t * 2.0) * 0.5;
}

// 光彩 (内側): 線のふちで濃く、内側に glowBlur かけて消えていく
// edge: 線のふちまでの距離 (負なら線の内側)
fn innerGlow(edge: f32, glowOpacity: f32, glowBlur: f32) -> f32 {
  return (1.0 - smoothstep(-glowBlur, glowBlur, -edge)) * glowOpacity;
}

// ぼかしていない、両端が丸い線を評価する
// perp: 線の中心からの垂直方向の距離 (符号つき)、pathLen: 中心から線に沿って進んだ距離、r: 線の半分の太さ
// 戻り値 x: 線の濃さ (0〜1)、y: 光彩 (内側) の濃さ (0〜1)
fn sharpLine(perp: f32, pathLen: f32, r: f32, head: f32, tail: f32, aa: f32, glowOpacity: f32, glowBlur: f32) -> vec2f {
  // 両端を丸くする: 端から半径 r だけ内側を円の中心にして、その外は円までの距離を使う
  let along = max(max(pathLen - (head - r), (tail + r) - pathLen), 0.0);
  let edge = length(vec2f(perp, along)) - r;
  let coverage = 1.0 - smoothstep(-aa, aa, edge);
  return vec2f(coverage, innerGlow(edge, glowOpacity, glowBlur));
}

// 誤差関数 erf の近似 (誤差 1e-4 程度)。ガウスぼかしを式で求めるのに使う
fn erf(x: f32) -> f32 {
  let a = 0.147;
  let x2 = x * x;
  return sign(x) * sqrt(1.0 - exp(-x2 * (1.27323954 + a * x2) / (1.0 + a * x2)));
}

// 幅 [lo, hi] の箱を標準偏差 sigma でガウスぼかししたときの、位置 x での値
fn blurredBox(x: f32, lo: f32, hi: f32, sigma: f32) -> f32 {
  let k = 0.70710678 / sigma; // 1 / (sigma * √2)
  return 0.5 * (erf((hi - x) * k) - erf((lo - x) * k));
}

// アピアランスの 1 項目ぶんの線を評価する
// baseR: 太さの倍率をかける前の、線の半分の太さ
// taps: 光彩付きの線をぼかすときのサンプル数 (片側)
// 戻り値 x: 線の濃さ (0〜1)、y: 光彩 (内側) の濃さ (0〜1)
fn layerLine(l: Layer, perp: f32, pathLen: f32, baseR: f32, head: f32, tail: f32, px: f32, taps: i32) -> vec2f {
  let r = baseR * l.params.z;
  // ぼかしは線の太さ (2r) に対する割合で持っているので、その場所の太さで m に直す
  // ガウスぼかしの標準偏差 = ぼかし半径の半分 = 割合 x 2r / 2
  let sigma = l.params.x * r;
  let glowOpacity = l.glowColor.a;
  let glowBlur = l.params.y * 2.0 * r;

  if (sigma <= px) {
    // ぼかしなし: 両端が丸いくっきりした線
    return sharpLine(perp, pathLen, r, head, tail, px, glowOpacity, glowBlur);
  }
  // 線の方向は長方形として式でぼかす (両端の丸みと太さの変化はぼかしに埋もれるので無視する)
  let alongCov = blurredBox(pathLen, tail, head, sigma);
  if (glowOpacity <= 0.0) {
    // 光彩なし: 太さ方向も式でぼかす
    return vec2f(blurredBox(perp, -r, r, sigma) * alongCov, 0.0);
  }
  // 光彩あり: 光彩の濃さが断面で変わるので、太さ方向は ±2σ をサンプルしてガウスぼかし
  let tapStep = 2.0 * sigma / f32(taps);
  var wSum = 0.0;
  var cov = 0.0;
  var gl = 0.0;
  for (var k = -taps; k <= taps; k++) {
    let o = f32(k) * tapStep;
    let w = exp(-o * o / (2.0 * sigma * sigma));
    // 各サンプルはサンプル間隔ぶん滑らかにして、縞にならないようにする
    let edge = abs(perp + o) - r;
    let c = 1.0 - smoothstep(-max(tapStep, px), max(tapStep, px), edge);
    wSum += w;
    cov += w * c;
    gl += w * c * innerGlow(edge, glowOpacity, glowBlur);
  }
  return vec2f(cov / wSum * alongCov, select(0.0, gl / cov, cov > 1e-5));
}
