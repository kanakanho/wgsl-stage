struct Uniforms {
  viewProj: mat4x4f,
  // x: 横幅, y: 奥行き, z: 高さ, w: 経過時間 (秒)
  room: vec4f,
  // x: 投影エリア zMin, y: zMax, z: 壁の投影 yMin, w: yMax
  proj: vec4f,
}

@group(0) @binding(0) var<uniform> u: Uniforms;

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

// 映像の代わりのプレースホルダー (時間で変化する模様)
fn videoPlaceholder(uv: vec2f, t: f32) -> vec3f {
  let c = 0.5 + 0.5 * cos(6.28318 * (vec3f(0.0, 0.33, 0.67) + uv.x * 0.8 + uv.y * 0.4 + t * 0.1));
  let waves = 0.5 + 0.5 * sin(uv.x * 20.0 + t * 1.5) * sin(uv.y * 14.0 - t * 1.1);
  let grid = step(0.97, fract(uv.x * 16.0)) + step(0.97, fract(uv.y * 8.0));
  return mix(c * (0.6 + 0.4 * waves), vec3f(1.0), clamp(grid, 0.0, 1.0) * 0.3);
}

@fragment
fn fs_main(in: VSOut) -> @location(0) vec4f {
  let n = normalize(in.normal);
  let proj = projectionUV(in.worldPos, n);
  if (proj.z > 0.5) {
    // 投影エリアは自己発光として扱う
    return vec4f(videoPlaceholder(proj.xy, u.room.w), 1.0);
  }

  // 白い床・壁。照明がないので環境光のみで暗く見える
  let albedo = vec3f(1.0);
  // 面の向きでわずかに明るさを変えて形がわかるようにする
  let faceShade = 0.03 + 0.012 * n.y + 0.006 * abs(n.x);
  return vec4f(albedo * faceShade, 1.0);
}
