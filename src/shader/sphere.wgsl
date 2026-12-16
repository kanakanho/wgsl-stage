// サッカーボール (切頂二十面体) の頂点と辺だけが、雷のように光る
// 1. scene: 辺を細い折れ線 (max で重ねる)、頂点を小さな点 (足し合わせる) として、明るさだけを浮動小数のテクスチャに描く
// 2. down / blur: 1/4 の解像度に縮めて縦横にガウスぼかしをかけ、光のにじみを作る
// 3. composite: 芯の色とにじみの色を付けて重ね、明るすぎる所を丸めて画面に出す

struct Uniforms {
  // x: 幅, y: 高さ (ピクセル), z: 経過時間 (秒), w: 見え具合 (0〜1)
  screen: vec4f,
  // x: 未使用, y: 回転角 (ラジアン), z: 傾き (ラジアン), w: カメラの位置 (球の中心から手前へ、球の半径の何倍。0 で中心)
  view: vec4f,
  // x: 頂点の揺れの大きさ (半径に対する割合), y: 頂点の揺れの速さ, z: 稲妻が走り直す回数 (毎秒), w: 辺の膨らみ (0 で直線、1 で球面に沿う)
  wobble: vec4f,
  // x: 辺のゆらぎの大きさ (辺の長さに対する割合), y: 1 本の辺の折れ曲がりの細かさ, z: ゆらぎの速さ, w: 明滅の強さ (0〜1)
  jitter: vec4f,
  // x: 芯の太さ, y: 頂点の大きさ (どちらも画面の高さに対する割合), z: 芯の明るさ, w: にじみの明るさ
  light: vec4f,
  // x: 1 本の辺の分割数, y: 辺の数, z: 奥側の明るさ (0〜1), w: 頂点の明るさ
  misc: vec4f,
  // rgb: 芯の色
  color: vec4f,
  // rgb: にじみの色
  glow: vec4f,
  // x: 焦点距離 (ピクセル。奥行き 1 の所で長さ 1 が何ピクセルに映るか), y: カメラが球の中にいる度合い (0 で外、1 で中)
  cam: vec4f,
}

@group(0) @binding(0) var<uniform> u: Uniforms;
@group(0) @binding(1) var<storage, read> verts: array<vec4f>;
@group(0) @binding(2) var<storage, read> edges: array<vec2u>;
@group(0) @binding(3) var samp: sampler;
@group(0) @binding(4) var texA: texture_2d<f32>;
@group(0) @binding(5) var texB: texture_2d<f32>;
// ぼかしの設定 x, y: 1 サンプルずつ進む量 (UV), z: 標準偏差 (サンプル数), w: 片側のサンプル数
@group(0) @binding(6) var<uniform> blurDir: vec4f;

const PI: f32 = 3.14159265;
const TAU: f32 = 6.28318531;

// ---- 乱数 ----

fn pcg(v: u32) -> u32 {
  let s = v * 747796405u + 2891336453u;
  let w = ((s >> ((s >> 28u) + 4u)) ^ s) * 277803737u;
  return (w >> 22u) ^ w;
}

fn hash1(a: u32, b: u32) -> f32 {
  return f32(pcg(a ^ pcg(b))) / 4294967295.0;
}

fn hash3(a: u32, b: u32) -> vec3f {
  let h1 = pcg(a ^ pcg(b));
  let h2 = pcg(h1);
  let h3 = pcg(h2);
  return vec3f(f32(h1), f32(h2), f32(h3)) / 4294967295.0;
}

fn latticeHash(x: i32, y: i32, seed: u32) -> f32 {
  return hash1(u32(x) ^ pcg(seed), u32(y));
}

// 2 次元のバリューノイズ (-1〜1)。x 方向は直線でつなぎ (稲妻のように角ばる)、y 方向 (時間) は滑らかにつなぐ
fn jaggedNoise(p: vec2f, seed: u32) -> f32 {
  let i = vec2i(floor(p));
  let f = fract(p);
  let fy = f.y * f.y * (3.0 - 2.0 * f.y);
  let a = latticeHash(i.x, i.y, seed);
  let b = latticeHash(i.x + 1, i.y, seed);
  let c = latticeHash(i.x, i.y + 1, seed);
  let d = latticeHash(i.x + 1, i.y + 1, seed);
  return mix(mix(a, b, f.x), mix(c, d, f.x), fy) * 2.0 - 1.0;
}

// 細かさを変えて重ねる。大きくうねりつつ、細かくギザギザにする
fn fbm(p: vec2f, seed: u32) -> f32 {
  var sum = 0.0;
  var amp = 0.5;
  var q = p;
  for (var k = 0u; k < 5u; k++) {
    sum += jaggedNoise(q, seed + k * 101u) * amp;
    q = q * vec2f(2.1, 1.7) + vec2f(13.7, 5.3);
    amp *= 0.55;
  }
  return sum;
}

// ---- 形 ----

// 頂点 i の今の位置。もとの位置 (半径 1 の球の上) から、ゆっくり別々の向きにさまよう
fn vertexPos(i: u32) -> vec3f {
  let t = u.screen.z * u.wobble.y;
  var off = vec3f(0.0);
  for (var k = 0u; k < 3u; k++) {
    let phase = hash3(i, k);
    let freq = 0.5 + hash3(i, k + 16u);
    let kf = f32(k) + 1.0;
    off += sin(t * freq * kf + phase * TAU) / kf;
  }
  // 重ねた波の大きさ (1 + 1/2 + 1/3) で割って、揺れの大きさをそろえる
  return verts[i].xyz + off * (u.wobble.x / 1.8333);
}

// 辺 e の上、始点から s (0〜1) 進んだ所の点。稲妻のように折れ曲がりながらゆらぐ
fn edgePoint(e: u32, s: f32) -> vec3f {
  let ab = edges[e];
  let a = vertexPos(ab.x);
  let b = vertexPos(ab.y);
  var p = mix(a, b, s);
  // 膨らみ: 両端の半径の間をとった球面まで押し出す
  let r = mix(length(a), length(b), s);
  p = mix(p, normalize(p) * r, u.wobble.w);

  let d = b - a;
  let len = length(d);
  // 辺に垂直な 2 方向 (球の表面に沿う向きと、球の外向き)
  let n1 = normalize(cross(d, p));
  let n2 = normalize(cross(n1, d));
  // 時間で滑らかに流れつつ、稲妻が走り直すたびに形が飛ぶ
  let time = u.screen.z;
  let strike = select(0.0, floor(time * u.wobble.z) * 17.31, u.wobble.z > 0.0);
  let np = vec2f(s * u.jitter.y, time * u.jitter.z + strike);
  // 両端は頂点につながるので動かさない
  let env = sin(PI * s);
  let amp = u.jitter.x * len * env;
  return p + (n1 * fbm(np, e * 2u) + n2 * fbm(np, e * 2u + 1u)) * amp;
}

// これより手前 (カメラに近い所・カメラの後ろ) は描かない
const NEAR: f32 = 0.02;

// 球を回し、カメラから見た位置にする。カメラは z 軸の上にいて -z の向きを見る
// 戻り値 xyz: カメラから見た位置 (z は奥ほど大きい奥行き), w: 手前ほど 1、奥ほど 0 (球の中心から見て)
fn toView(p: vec3f) -> vec4f {
  let ca = cos(u.view.y);
  let sa = sin(u.view.y);
  let q1 = vec3f(ca * p.x + sa * p.z, p.y, -sa * p.x + ca * p.z);
  let ct = cos(u.view.z);
  let st = sin(u.view.z);
  let q = vec3f(q1.x, ct * q1.y - st * q1.z, st * q1.y + ct * q1.z);
  return vec4f(q.x, q.y, u.view.w - q.z, clamp(q.z * 0.5 + 0.5, 0.0, 1.0));
}

// 透視投影して画面の位置 (ピクセル、左上が原点) にする。奥行きは NEAR 以上にしておくこと
fn toScreen(v: vec3f) -> vec2f {
  let s = v.xy / v.z * u.cam.x;
  return u.screen.xy * 0.5 + vec2f(s.x, -s.y);
}

// 外から見るときは奥側を暗くする。中から見るときはどれも同じ明るさ
fn depthBright(front: f32) -> f32 {
  return mix(mix(u.misc.z, 1.0, front), 1.0, u.cam.y);
}

// 辺ごとの明滅 (毎秒 10 回くらい、ちらちら変わる)
fn flicker(seed: u32) -> f32 {
  let n = jaggedNoise(vec2f(u.screen.z * 10.0, 0.5), seed + 7777u) * 0.5 + 0.5;
  return 1.0 - u.jitter.w * n;
}

fn toClip(px: vec2f) -> vec4f {
  let ndc = px / u.screen.xy * 2.0 - 1.0;
  return vec4f(ndc.x, -ndc.y, 0.0, 1.0);
}

// 四角形の 6 頂点。x: 0 で始点側、1 で終点側、y: -1 / 1 で線の左右
fn corner(i: u32) -> vec2f {
  var c = array<vec2f, 6>(
    vec2f(0.0, -1.0), vec2f(1.0, -1.0), vec2f(0.0, 1.0),
    vec2f(0.0, 1.0), vec2f(1.0, -1.0), vec2f(1.0, 1.0),
  );
  return c[i];
}

// ---- 辺: 1 本を segments 個に分けた折れ線。1 区間を 1 つの四角形で描く ----

struct LineOut {
  @builtin(position) pos: vec4f,
  @location(0) px: vec2f,
  @location(1) @interpolate(flat) a: vec2f,
  @location(2) @interpolate(flat) b: vec2f,
  @location(3) @interpolate(flat) bright: f32,
}

fn halfWidth() -> f32 {
  return u.light.x * u.screen.y * 0.5;
}

@vertex
fn vs_line(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> LineOut {
  let segs = max(u32(u.misc.x), 1u);
  let e = ii / segs;
  let k = ii % segs;
  var va = toView(edgePoint(e, f32(k) / f32(segs)));
  var vb = toView(edgePoint(e, f32(k + 1u) / f32(segs)));

  var out: LineOut;
  // カメラの後ろにかかる区間は、手前の面で切る。全部後ろなら描かない
  if (va.z < NEAR && vb.z < NEAR) {
    out.pos = vec4f(2.0, 2.0, 0.0, 1.0);
    return out;
  }
  if (va.z < NEAR) {
    va = mix(vb, va, (vb.z - NEAR) / (vb.z - va.z));
  }
  else if (vb.z < NEAR) {
    vb = mix(va, vb, (va.z - NEAR) / (va.z - vb.z));
  }
  let pa = vec3f(toScreen(va.xyz), va.w);
  let pb = vec3f(toScreen(vb.xyz), vb.w);

  // 線の太さ + アンチエイリアスの分だけ、区間を前後左右に広げた四角形
  let ext = max(halfWidth(), 0.5) + 1.5;
  let dv = pb.xy - pa.xy;
  let dir = select(vec2f(1.0, 0.0), dv / length(dv), length(dv) > 1e-4);
  let nrm = vec2f(-dir.y, dir.x);
  let c = corner(vi);
  let base = select(pa.xy - dir * ext, pb.xy + dir * ext, c.x > 0.5);
  let px = base + nrm * c.y * ext;

  out.pos = toClip(px);
  out.px = px;
  out.a = pa.xy;
  out.b = pb.xy;
  out.bright = depthBright((pa.z + pb.z) * 0.5) * flicker(e);
  return out;
}

@fragment
fn fs_line(in: LineOut) -> @location(0) vec4f {
  let ab = in.b - in.a;
  let t = clamp(dot(in.px - in.a, ab) / max(dot(ab, ab), 1e-6), 0.0, 1.0);
  let d = length(in.px - (in.a + ab * t));
  // 1 ピクセルより細い線は、太さの分だけ暗くして 1 ピクセルで描く
  let hw = halfWidth();
  let w = max(hw, 0.5);
  let cov = clamp(w + 0.5 - d, 0.0, 1.0) * (hw / w);
  return vec4f(cov * in.bright, 0.0, 0.0, 1.0);
}

// ---- 頂点: 光の粒 ----

struct NodeOut {
  @builtin(position) pos: vec4f,
  @location(0) local: vec2f, // 中心からの位置 (半径 1)
  @location(1) @interpolate(flat) bright: f32,
}

@vertex
fn vs_node(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> NodeOut {
  let v = toView(vertexPos(ii));
  var out: NodeOut;
  if (v.z < NEAR) {
    out.pos = vec4f(2.0, 2.0, 0.0, 1.0); // カメラの後ろ
    return out;
  }
  let r = max(u.light.y * u.screen.y, 1.0) * 2.0;
  let c = corner(vi);
  let local = vec2f(c.x * 2.0 - 1.0, c.y);
  out.pos = toClip(toScreen(v.xyz) + local * r);
  out.local = local;
  out.bright = depthBright(v.w) * flicker(ii + 4096u) * u.misc.w;
  return out;
}

@fragment
fn fs_node(in: NodeOut) -> @location(0) vec4f {
  // 半径の半分あたりまでが明るい芯、その外へ急に消える
  let d2 = dot(in.local, in.local) * 4.0;
  let v = exp(-d2 * 2.0) * in.bright;
  return vec4f(v, 0.0, 0.0, 1.0);
}

// ---- 画面全体の処理 ----

struct FullOut {
  @builtin(position) pos: vec4f,
  @location(0) uv: vec2f,
}

@vertex
fn vs_full(@builtin(vertex_index) i: u32) -> FullOut {
  let p = vec2f(f32((i << 1u) & 2u), f32(i & 2u));
  var out: FullOut;
  out.pos = vec4f(p * 2.0 - 1.0, 0.0, 1.0);
  out.uv = vec2f(p.x, 1.0 - p.y);
  return out;
}

// 1/4 に縮める: 2x2 テクセルを 1 回で平均する線形サンプルを 4 つ (4x4 テクセル分)
@fragment
fn fs_down(in: FullOut) -> @location(0) vec4f {
  let texel = 1.0 / vec2f(textureDimensions(texA));
  var sum = 0.0;
  for (var k = 0; k < 4; k++) {
    let o = vec2f(f32(k & 1) * 2.0 - 1.0, f32(k >> 1) * 2.0 - 1.0) * texel;
    sum += textureSampleLevel(texA, samp, in.uv + o, 0.0).r;
  }
  return vec4f(sum * 0.25, 0.0, 0.0, 1.0);
}

@fragment
fn fs_blur(in: FullOut) -> @location(0) vec4f {
  let sigma = max(blurDir.z, 0.5);
  let taps = i32(blurDir.w);
  var sum = 0.0;
  var wSum = 0.0;
  for (var k = -taps; k <= taps; k++) {
    let fk = f32(k);
    let w = exp(-fk * fk / (2.0 * sigma * sigma));
    sum += w * textureSampleLevel(texA, samp, in.uv + blurDir.xy * fk, 0.0).r;
    wSum += w;
  }
  return vec4f(sum / wSum, 0.0, 0.0, 1.0);
}

@fragment
fn fs_composite(in: FullOut) -> @location(0) vec4f {
  let core = textureSampleLevel(texA, samp, in.uv, 0.0).r;
  let halo = textureSampleLevel(texB, samp, in.uv, 0.0).r;
  let c = (u.color.rgb * core * u.light.z + u.glow.rgb * halo * u.light.w) * clamp(u.screen.w, 0.0, 1.0);
  // 明るすぎる所は白に寄せて丸める
  return vec4f(1.0 - exp(-c), 1.0);
}
