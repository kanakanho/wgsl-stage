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

struct Uniforms {
  viewProj: mat4x4f,
  // x: 横幅, y: 奥行き, z: 高さ, w: 経過時間 (秒)
  room: vec4f,
  // x: 投影エリア zMin, y: zMax, z: 壁の投影 yMin, w: yMax
  proj: vec4f,
  // x: 投影エリアの灰色, y: 投影されていない床・壁の灰色, z: レイヤー数, w: 放射線の本数
  look: vec4f,
  // x: 中心での線の太さ (m), y: 1m 進むごとに増える太さ (m), z: 角度オフセット (ラジアン), w: 光彩付きの線のぼかしサンプル数
  line: vec4f,
  // x: 伸びる, y: 止まる, z: 消える, w: 休む (秒)
  anim: vec4f,
  // x: 全レイヤーで一番大きいぼかし (線の太さに対する割合), y: 一番大きい太さの倍率
  // z: アニメーションの種類 (params.ts の ANIM_PATTERNS の順), w: 1 本ずつ順番に伸びるときのずれ (秒)
  extra: vec4f,
  // x: 線が出てくるときのイージング, y: 消えていくときのイージング (params.ts の EASINGS の順)
  ease: vec4f,
  // 床の模様 (虹色回転) x: 円の直径, y: 正方形の一辺, z: パスの太さ (m), w: 不透明度
  art: vec4f,
  // x: 床の模様の色の回転角 (ラジアン)
  artAnim: vec4f,
  // 床の模様 x: レイヤー数, y: 一番大きいぼかし (線の太さに対する割合), z: 一番大きい太さの倍率
  artInfo: vec4f,
  // 光の線のアピアランス (下から順に重ねる)
  layers: array<Layer, MAX_LAYERS>,
  // 床の模様のアピアランス (下から順に重ねる)
  artLayers: array<Layer, MAX_LAYERS>,
}

@group(0) @binding(0) var<uniform> u: Uniforms;
@group(0) @binding(1) var artSampler: sampler;
// 床の模様の円錐グラデーションの色 (横 1 周ぶん)
@group(0) @binding(2) var gradientTex: texture_2d<f32>;

struct VSOut {
  @builtin(position) position: vec4f,
  @location(0) worldPos: vec3f,
  @location(1) normal: vec3f,
}

@vertex
fn vs_main(@location(0) pos: vec3f, @location(1) normal: vec3f) -> VSOut {
  var out: VSOut;
  out.position = u.viewProj * vec4f(pos, 1.0);
  out.worldPos = pos;
  out.normal = normal;
  return out;
}

// 投影エリア内なら xy に UV、z に 1 を返す。エリア外なら z = 0
fn projectionUV(p: vec3f, n: vec3f) -> vec3f {
  let hw = u.room.x * 0.5;
  let zMin = u.proj.x;
  let zMax = u.proj.y;
  let inZ = p.z >= zMin && p.z <= zMax;
  let v = (p.z - zMin) / (zMax - zMin);

  // 床: 縦4 x 横8
  if (n.y > 0.5 && inZ) {
    return vec3f((p.x + hw) / u.room.x, v, 1.0);
  }

  // 左右の壁: 縦4 x 高さ yMin〜yMax
  let inY = p.y >= u.proj.z && p.y <= u.proj.w;
  if (abs(n.x) > 0.5 && inZ && inY) {
    let h = (p.y - u.proj.z) / (u.proj.w - u.proj.z);
    return vec3f(v, h, 1.0);
  }

  return vec3f(0.0);
}

fn cross2(a: vec2f, b: vec2f) -> f32 {
  return a.x * b.y - a.y * b.x;
}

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
// 戻り値 x: 線の濃さ (0〜1)、y: 光彩 (内側) の濃さ (0〜1)
fn layerLine(l: Layer, perp: f32, pathLen: f32, baseR: f32, head: f32, tail: f32, px: f32) -> vec2f {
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
  let taps = i32(u.line.w);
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

// アニメーションの種類 (params.ts の ANIM_PATTERNS と同じ順)
const ANIM_NONE: i32 = 0; // 何もない (線を描かない)
const ANIM_GROW: i32 = 1; // 線が伸びていく (一斉に)
const ANIM_SEQUENCE: i32 = 2; // 線が伸びていく (1 本ずつ順番に)
const ANIM_GATHER: i32 = 3; // 光が集まってくる (一斉に)
const ANIM_GATHER_SEQUENCE: i32 = 4; // 光が集まってくる (1 本ずつ順番に)
const ANIM_STATIC: i32 = 5; // 線を常に表示 (動かない)

// 線が伸びていくアニメーション: 時刻 t (1 周期の中の秒) での先端 head と後端 tail
// 中心から線に沿った距離 (m) で、tail〜head の間だけ線が見える
fn growHeadTail(t: f32, maxLen: f32) -> vec2f {
  let a = u.anim;
  let head = maxLen * ease(i32(u.ease.x), t / max(a.x, 1e-3));
  let tail = maxLen * ease(i32(u.ease.y), (t - a.x - a.y) / max(a.z, 1e-3));
  return vec2f(head, tail);
}

// i 本目の線の先端 head と後端 tail
fn rayHeadTail(i: i32, rayCount: i32, maxLen: f32) -> vec2f {
  let pattern = i32(u.extra.z);
  let a = u.anim;
  let cycle = max(a.x + a.y + a.z + a.w, 1e-3);
  if (pattern == ANIM_STATIC) {
    return vec2f(maxLen, 0.0);
  }

  var ht: vec2f;
  if (pattern == ANIM_SEQUENCE || pattern == ANIM_GATHER_SEQUENCE) {
    // 1 本ずつ順番に遅らせる。全部が消え終わってから次の周期を始める
    let stagger = max(u.extra.w, 0.0);
    let delay = stagger * f32(i) / f32(max(rayCount, 1));
    let t = u.room.w % (cycle + stagger) - delay;
    ht = growHeadTail(t, maxLen);
  }
  else {
    ht = growHeadTail(u.room.w % cycle, maxLen);
  }

  if (pattern == ANIM_GATHER || pattern == ANIM_GATHER_SEQUENCE) {
    // 光が集まってくる: 伸びていく線を、線に沿って前後反転させる
    // 天井 (経路の端) から光が現れて中心へ向かい、後ろ側も中心へ向かって消えていく
    return vec2f(maxLen - ht.y, maxLen - ht.x);
  }
  return ht;
}

// ステージ (床の投影エリア) の中心から放射状に伸びる線を、アピアランスの順に重ねた色
// 床では中心から放射状に伸び、壁にぶつかった所からは壁を縦に上っていく
// 中心から端へ、壁の下から上へ少しずつ太くなる
// px: 1 ピクセルの大きさ (m)。くっきりした線のアンチエイリアスに使う
fn radialLines(base: vec3f, p: vec3f, n: vec3f, px: f32) -> vec3f {
  let center = vec2f(0.0, (u.proj.x + u.proj.y) * 0.5);
  let q = p.xz - center;
  let onWall = abs(n.y) < 0.5;
  // 壁に沿った水平方向
  let tangent = vec2f(-n.z, n.x);

  if (i32(u.extra.z) == ANIM_NONE) {
    return base; // 何もない: 投影エリアの灰色のまま
  }
  // 一番遠い経路 = 中心から投影エリアの角までの床の長さ + 天井の高さ
  let maxLen = length(vec2f(u.room.x * 0.5, (u.proj.y - u.proj.x) * 0.5)) + u.room.z;

  let layerCount = min(i32(u.look.z), MAX_LAYERS);
  let rayCount = i32(u.look.w);

  // レイヤーごとの、線の濃さ (重なりは合成) / 濃さの合計 / 濃さ x 光彩の合計
  var cov: array<f32, MAX_LAYERS>;
  var covSum: array<f32, MAX_LAYERS>;
  var glowSum: array<f32, MAX_LAYERS>;

  for (var i = 0; i < rayCount; i++) {
    // アニメーションの進み具合: tail〜head の間だけ線が見える
    let ht = rayHeadTail(i, rayCount, maxLen);
    let head = ht.x;
    let tail = ht.y;
    if (head <= tail) {
      continue; // まだ伸び始めていない / 消え終わった
    }
    let ang = (f32(i) * 6.28318531 / f32(rayCount)) + u.line.z; // 360° / 本数 刻み
    let dir = vec2f(sin(ang), -cos(ang));
    // 床: 線の中心からの垂直距離 (符号つき) と、中心から dir 方向に進んだ距離
    var perp = cross2(q, dir);
    var pathLen = dot(q, dir);
    if (onWall) {
      // 壁: 半直線が壁にぶつかった点から、壁に沿って測った水平距離
      let c = cross2(dir, tangent);
      if (abs(c) < 1e-3) {
        continue; // 壁と平行な線はぶつからない
      }
      perp = perp / abs(c);
      // 中心からぶつかった点までの床の長さ + 壁を上った高さ
      pathLen = cross2(q, tangent) / c + p.y;
    }
    // ぼかしても届かない線は飛ばす (重いので)
    // ぼかしが届く距離 = 一番大きいぼかしの割合 x その場所の一番太い線の太さ (太さの変化ぶん少し余裕を持たせる)
    let wMax = (u.line.x + u.line.y * max(pathLen, 0.0)) * u.extra.y;
    let reach = u.extra.x * wMax * 1.5 + 2.0 * px;
    if (pathLen < -reach) {
      continue; // 中心から dir 方向の半直線の付近だけを対象にする
    }
    if (abs(perp) > wMax * 0.5 + reach) {
      continue;
    }

    let baseR = (u.line.x + u.line.y * max(pathLen, 0.0)) * 0.5;
    for (var li = 0; li < layerCount; li++) {
      let v = layerLine(u.layers[li], perp, pathLen, baseR, head, tail, px);
      cov[li] = 1.0 - (1.0 - cov[li]) * (1.0 - clamp(v.x, 0.0, 1.0));
      covSum[li] += v.x;
      glowSum[li] += v.x * v.y;
    }
  }

  // 下から順に重ねる: 線の色に光彩を「通常」で重ね、不透明度をかけて下の色に重ねる
  var color = base;
  for (var li = 0; li < layerCount; li++) {
    let l = u.layers[li];
    let glow = select(0.0, glowSum[li] / covSum[li], covSum[li] > 1e-5);
    let lineColor = mix(l.color.rgb, l.glowColor.rgb, glow);
    color = mix(color, lineColor, cov[li] * l.color.a);
  }
  return color;
}

// 線分 a-b までの距離
fn segmentDistance(p: vec2f, a: vec2f, b: vec2f) -> f32 {
  let ab = b - a;
  let t = clamp(dot(p - a, ab) / dot(ab, ab), 0.0, 1.0);
  return length(p - a - ab * t);
}

// 中心が原点、一辺 2h の正方形の輪郭までの距離
fn squareOutlineDistance(p: vec2f, h: f32) -> f32 {
  let d = abs(p) - vec2f(h);
  let sd = length(max(d, vec2f(0.0))) + min(max(d.x, d.y), 0.0);
  return abs(sd);
}

// 床の模様のパスまでの距離 (m)。q は模様の中心からの床の位置 (x, z)
// - 正方形と、同じ大きさの正方形を 45° 回したもの (頂点は 8 方向に 45° 刻み。奥 (-z) にひし形の頂点)
// - その外側を囲う円
// - 隣り合う 2 つの頂点の、ちょうど間の方向にある円周上の点へ、両側の頂点から線を伸ばす
// 1 本のパスとして扱うので、重なった所も 1 本の線と同じ見た目にする (距離の最小値を使う)
fn artDistance(q: vec2f) -> f32 {
  let R = u.art.x * 0.5;
  let h = u.art.y * 0.5;
  let s = 0.70710678;
  // 45° 回した座標で測れば、回した正方形も軸に沿った正方形になる
  let qr = vec2f(q.x + q.y, q.y - q.x) * s;
  var d = min(squareOutlineDistance(q, h), squareOutlineDistance(qr, h));
  d = min(d, abs(length(q) - R));

  let vr = h * 1.41421356; // 頂点までの距離
  for (var k = 0; k < 8; k++) {
    let a0 = f32(k) * 0.78539816;
    let v0 = vr * vec2f(sin(a0), -cos(a0));
    let v1 = vr * vec2f(sin(a0 + 0.78539816), -cos(a0 + 0.78539816));
    let c = R * vec2f(sin(a0 + 0.39269908), -cos(a0 + 0.39269908));
    d = min(d, min(segmentDistance(q, v0, c), segmentDistance(q, c, v1)));
  }
  return d;
}

// 床の模様 (虹色回転) を base の上に重ねる
// パスは床の模様のアピアランス (光の線とは別) の順に、光の線と同じ計算で重ねる
// 「色をグラデーションにする」線だけ、線の色を回る円錐グラデーションの色に置き換える
fn floorArt(base: vec3f, p: vec3f, px: f32) -> vec3f {
  let opacity = clamp(u.art.w, 0.0, 1.0);
  if (opacity <= 0.0) {
    return base;
  }
  let center = vec2f(0.0, (u.proj.x + u.proj.y) * 0.5);
  let q = p.xz - center;
  let d = artDistance(q);

  // ぼかしても届かない所は飛ばす
  let wMax = u.art.z * u.artInfo.z;
  let reach = u.artInfo.y * wMax * 1.5 + 2.0 * px;
  if (d > wMax * 0.5 + reach) {
    return base;
  }

  // 上から見て時計回りの角度 (0 = 奥)。回したぶんだけ戻してグラデーションを引く
  let ang = atan2(q.x, -q.y) - u.artAnim.x;
  let grad = textureSampleLevel(gradientTex, artSampler, vec2f(ang / 6.28318531, 0.5), 0.0).rgb;

  var color = base;
  let layerCount = min(i32(u.artInfo.x), MAX_LAYERS);
  for (var li = 0; li < layerCount; li++) {
    let l = u.artLayers[li];
    // 端のない線として評価する (先端・後端は十分遠くに置く)
    let v = layerLine(l, d, 0.0, u.art.z * 0.5, 1e6, -1e6, px);
    let baseColor = select(l.color.rgb, grad, l.params.w > 0.5);
    let lineColor = mix(baseColor, l.glowColor.rgb, v.y);
    color = mix(color, lineColor, clamp(v.x, 0.0, 1.0) * l.color.a * opacity);
  }
  return color;
}

@fragment
fn fs_main(in: VSOut) -> @location(0) vec4f {
  let n = normalize(in.normal);
  let proj = projectionUV(in.worldPos, n);
  // 1 ピクセルの大きさ (m)。dpdx/dpdy は分岐の外 (一様な制御フロー) で計算する必要がある
  let px = max(length(dpdx(in.worldPos)), length(dpdy(in.worldPos)));
  if (proj.z > 0.5) {
    // 投影エリアの灰色の上に、床なら模様を、その上に放射線をアピアランスの順に重ねる
    var base = vec3f(u.look.x);
    if (n.y > 0.5) {
      base = floorArt(base, in.worldPos, px);
    }
    return vec4f(radialLines(base, in.worldPos, n, px), 1.0);
  }

  // 投影されていない床・壁は暗い灰色
  // 面の向きでわずかに明るさを変えて形がわかるようにする
  let faceShade = u.look.y * (1.0 + 0.3 * n.y + 0.15 * abs(n.x));
  return vec4f(vec3f(faceShade), 1.0);
}
