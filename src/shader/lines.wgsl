// 画面いっぱいに、ランダムな位置から上へ伸びる光の線を描く
// Layer / MAX_LAYERS / ease / layerLine などは line.wgsl (先頭に連結して読み込む)

struct Uniforms {
  // x: 幅, y: 高さ (ピクセル), z: 経過時間 (秒), w: 線の見え具合 (0〜1)
  screen: vec4f,
  // x: 背景画像の横 / 縦, y: 背景の明るさ, z: 線の本数, w: 光彩付きの線のぼかしサンプル数
  bg: vec4f,
  // x: 線の太さ (画面の高さに対する割合), y: 傾きの最大 (ラジアン)
  // z: 全レイヤーで一番大きいぼかし (線の太さに対する割合), w: 一番大きい太さの倍率
  shape: vec4f,
  // x: 伸びる, y: 止まる, z: 消える, w: 休む (秒)
  anim: vec4f,
  // x: 伸びるときのイージング, y: 消えるときのイージング (params.ts の EASINGS の順), z: レイヤー数
  ease: vec4f,
  // x: 背景画像を右へずらす量 (画面の幅に対する割合), y: 上へずらす量 (画面の高さに対する割合), z: 拡大率
  bgPos: vec4f,
  // x: 先端の不透明度, y: 終端の不透明度 (どちらも 1 なら変えない)
  // z: 先端から, w: 終端から不透明度をかける長さ (画面の高さに対する割合)
  fade: vec4f,
  // x: 位置のばらつき, y: タイミングのばらつき (0 で等間隔、1 でとなりの線との間隔の半分までずらす)
  spread: vec4f,
  // 光の線のアピアランス (下から順に重ねる)
  layers: array<Layer, MAX_LAYERS>,
}

@group(0) @binding(0) var<uniform> u: Uniforms;
@group(0) @binding(1) var bgSampler: sampler;
@group(0) @binding(2) var bgTex: texture_2d<f32>;

// 画面全体を覆う 1 枚の三角形
@vertex
fn vs_main(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f {
  let p = vec2f(f32((i << 1u) & 2u), f32(i & 2u));
  return vec4f(p * 2.0 - 1.0, 0.0, 1.0);
}

fn cross2(a: vec2f, b: vec2f) -> f32 {
  return a.x * b.y - a.y * b.x;
}

// 整数 2 つから 0〜1 の乱数を 2 つ作る (PCG ハッシュ)
fn pcg(v: u32) -> u32 {
  let s = v * 747796405u + 2891336453u;
  let w = ((s >> ((s >> 28u) + 4u)) ^ s) * 277803737u;
  return (w >> 22u) ^ w;
}

fn rand2(a: u32, b: u32) -> vec2f {
  let h1 = pcg(a ^ pcg(b));
  let h2 = pcg(h1);
  return vec2f(f32(h1), f32(h2)) / 4294967295.0;
}

// 背景画像。拡大率 1 では縦横比を保ったまま画面いっぱいに引き伸ばし、はみ出た所は切る
// そこから bgPos の分だけずらして拡大する。画像のない所は黒
// suv: 画面の UV (左上が 0、下が +y)
fn background(suv: vec2f, aspect: f32) -> vec3f {
  let ia = u.bg.x;
  let scale = max(u.bgPos.z, 1e-3);
  // ずらして拡大した画像の、画面いっぱいのときの位置に戻す (上へずらすので y は符号を逆に)
  let s = (suv - vec2f(u.bgPos.x, -u.bgPos.y) - 0.5) / scale + 0.5;
  var uv = s;
  if (aspect > ia) {
    uv.y = 0.5 + (s.y - 0.5) * ia / aspect;
  }
  else {
    uv.x = 0.5 + (s.x - 0.5) * aspect / ia;
  }
  // 分岐の外でサンプルする (一様な制御フローにするため)
  let c = textureSampleLevel(bgTex, bgSampler, clamp(uv, vec2f(0.0), vec2f(1.0)), 0.0).rgb;
  let inside = all(uv >= vec2f(0.0)) && all(uv <= vec2f(1.0));
  return select(vec3f(0.0), c * u.bg.y, inside);
}

@fragment
fn fs_main(@builtin(position) fragPos: vec4f) -> @location(0) vec4f {
  let res = u.screen.xy;
  let aspect = res.x / res.y;
  let base = background(fragPos.xy / res, aspect);

  let vis = clamp(u.screen.w, 0.0, 1.0);
  let layerCount = min(i32(u.ease.z), MAX_LAYERS);
  if (vis <= 0.0 || layerCount == 0) {
    return vec4f(base, 1.0);
  }

  // 画面の高さを 1 とした座標 (左下が原点、上が +y)
  let p = vec2f(fragPos.x, res.y - fragPos.y) / res.y;
  let px = 1.0 / res.y; // 1 ピクセルの大きさ
  let width = u.shape.x;
  let wMax = width * u.shape.w;
  let reach = u.shape.z * wMax * 1.5 + 2.0 * px; // ぼかしが届く距離
  // 線は画面の下の外から始まり、上の外まで伸びる (端の丸みやぼかしが画面内に見えないように)
  let margin = wMax * 0.5 + reach;

  let a = u.anim;
  let period = max(a.x + a.y + a.z + a.w, 1e-3);
  let count = i32(u.bg.z);
  let taps = i32(u.bg.w);

  // レイヤーごとの、線の濃さ (重なりは合成) / 濃さの合計 / 濃さ x 光彩の合計
  var cov: array<f32, MAX_LAYERS>;
  var covSum: array<f32, MAX_LAYERS>;
  var glowSum: array<f32, MAX_LAYERS>;

  for (var i = 0; i < count; i++) {
    // 線が出る順番に、1 周期の中で等間隔に始まりをずらす (タイミングのばらつきの分だけ前後させる)
    // 線 i の c 周期目は、全体で n = c x 本数 + i 番目に出る線になる
    let tJitter = (rand2(u32(i), 0xffffffffu).x - 0.5) * u.spread.y;
    let tt = u.screen.z + (f32(count - i) - tJitter) / f32(count) * period;
    let cycle = floor(tt / period);
    let t = tt - cycle * period;
    let r = rand2(u32(i), u32(cycle));
    let n = f32(i32(cycle) * count + i);

    let ang = (r.y * 2.0 - 1.0) * u.shape.y;
    let dir = vec2f(sin(ang), cos(ang));
    // 画面の高さの真ん中を通る位置。黄金比ずつ横にずらしていくと、続けて出る線は離れ、
    // 全体としては画面の横幅にむらなく散らばる。そこから位置のばらつきの分だけずらす
    let golden = fract(n * 0.61803399);
    let xMid = fract(golden + (r.x - 0.5) * u.spread.x / f32(count)) * aspect;
    let start = vec2f(xMid - tan(ang) * (0.5 + margin), -margin);
    let maxLen = (1.0 + 2.0 * margin) / cos(ang);

    let head = maxLen * ease(i32(u.ease.x), t / max(a.x, 1e-3));
    let tail = maxLen * ease(i32(u.ease.y), (t - a.x - a.y) / max(a.z, 1e-3));
    if (head <= tail) {
      continue; // まだ伸び始めていない / 消え終わった
    }

    let q = p - start;
    let perp = cross2(q, dir);
    let pathLen = dot(q, dir);
    if (abs(perp) > wMax * 0.5 + reach) {
      continue; // ぼかしても届かない線は飛ばす (重いので)
    }
    // 先端と終端から線に沿って不透明度をかける: 端では fade.x / fade.y、端から fade.z / fade.w 離れると 1
    let headA = mix(u.fade.x, 1.0, clamp((head - pathLen) / max(u.fade.z, 1e-4), 0.0, 1.0));
    let tailA = mix(u.fade.y, 1.0, clamp((pathLen - tail) / max(u.fade.w, 1e-4), 0.0, 1.0));
    let alpha = headA * tailA;

    for (var li = 0; li < layerCount; li++) {
      let v = layerLine(u.layers[li], perp, pathLen, width * 0.5, head, tail, px, taps);
      cov[li] = 1.0 - (1.0 - cov[li]) * (1.0 - clamp(v.x * alpha, 0.0, 1.0));
      covSum[li] += v.x;
      glowSum[li] += v.x * v.y;
    }
  }

  // stage と同じく、下から順に重ねる: 線の色に光彩を「通常」で重ね、不透明度をかけて下の色に重ねる
  var color = base;
  for (var li = 0; li < layerCount; li++) {
    let l = u.layers[li];
    let glow = select(0.0, glowSum[li] / covSum[li], covSum[li] > 1e-5);
    let lineColor = mix(l.color.rgb, l.glowColor.rgb, glow);
    color = mix(color, lineColor, cov[li] * l.color.a * vis);
  }
  return vec4f(color, 1.0);
}
