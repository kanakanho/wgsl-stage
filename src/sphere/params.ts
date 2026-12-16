// 雷のように光るサッカーボール (/sphere/) の見た目のパラメータ。URL のクエリパラメータで指定する
import { parseNum, searchString } from '../params'

export interface SphereParams {
  radius: number // 球の半径 (画面の高さに対する割合)
  rotate: number // 回転の速さ (度 / 秒)
  tilt: number // 回転軸の傾き (度)
  camera: number // 外から見るときの、カメラまでの距離 (球の半径の何倍。小さいほど遠近感が強い)
  inside: boolean // カメラを球の中に入れるか (C キーでも切り替えられる)
  fov: number // 中から見るときの視野角 (縦、度)
  move: number // カメラが外と中を行き来する時間 (秒)
  wobble: number // 頂点が動き回る大きさ (球の半径に対する割合)
  wobbleSpeed: number // 頂点が動き回る速さ
  bulge: number // 辺の膨らみ (0 で頂点どうしを直線で結ぶ、1 で球面に沿わせる)
  jitter: number // 辺のゆらぎの大きさ (辺の長さに対する割合)
  jitterFreq: number // 1 本の辺の折れ曲がりの細かさ
  jitterSpeed: number // 辺のゆらぎの速さ
  strike: number // 稲妻が走り直す (辺の形が飛ぶ) 回数 / 秒 (0 で飛ばない)
  flicker: number // 辺・頂点の明滅の強さ (0〜1)
  segments: number // 1 本の辺の分割数
  coreWidth: number // 芯の太さ (画面の高さに対する割合)
  coreBright: number // 芯の明るさ
  nodeSize: number // 頂点の光の大きさ (画面の高さに対する割合)
  nodeBright: number // 頂点の光の明るさ
  glowWidth: number // にじみの広がり (画面の高さに対する割合)
  glowBright: number // にじみの明るさ
  backDim: number // 奥側の明るさ (0〜1)
  color: string // 芯の色
  glowColor: string // にじみの色
  fade: number // キーで隠す / 出すときにかける時間 (秒)
  hidden: boolean // 最初から隠しておくか
}

export function defaultSphereParams(): SphereParams {
  return {
    radius: 0.32,
    rotate: 10,
    tilt: 20,
    camera: 4,
    inside: false,
    fov: 90,
    move: 2,
    wobble: 0.06,
    wobbleSpeed: 0.8,
    bulge: 1,
    jitter: 0.07,
    jitterFreq: 6,
    jitterSpeed: 2,
    strike: 6,
    flicker: 0.5,
    segments: 32,
    coreWidth: 0.0015,
    coreBright: 2.5,
    nodeSize: 0.005,
    nodeBright: 2,
    glowWidth: 0.012,
    glowBright: 2,
    backDim: 0.35,
    color: '#d8ecff',
    glowColor: '#3b7bff',
    fade: 0.6,
    hidden: false,
  }
}

export const NUMBER_KEYS = [
  'radius',
  'rotate',
  'tilt',
  'camera',
  'fov',
  'move',
  'wobble',
  'wobbleSpeed',
  'bulge',
  'jitter',
  'jitterFreq',
  'jitterSpeed',
  'strike',
  'flicker',
  'segments',
  'coreWidth',
  'coreBright',
  'nodeSize',
  'nodeBright',
  'glowWidth',
  'glowBright',
  'backDim',
  'fade',
] as const satisfies readonly (keyof SphereParams)[]

const HEX = /^#?[0-9a-f]{6}$/i

function parseColor(s: string | null, fallback: string): string {
  return s && HEX.test(s) ? `#${s.replace('#', '').toLowerCase()}` : fallback
}

export function sphereParamsFromURL(search: string): SphereParams {
  const q = new URLSearchParams(search)
  const p = defaultSphereParams()
  for (const k of NUMBER_KEYS)
    p[k] = parseNum(q.get(k), p[k])
  p.color = parseColor(q.get('color'), p.color)
  p.glowColor = parseColor(q.get('glowColor'), p.glowColor)
  p.hidden = q.get('hidden') === '1'
  p.inside = q.get('inside') === '1'
  return p
}

export function sphereParamsToSearch(p: SphereParams): string {
  const q = new URLSearchParams()
  for (const k of NUMBER_KEYS)
    q.set(k, String(p[k]))
  // # は URL では区切りになるので外して書く
  q.set('color', p.color.slice(1))
  q.set('glowColor', p.glowColor.slice(1))
  if (p.hidden)
    q.set('hidden', '1')
  if (p.inside)
    q.set('inside', '1')
  return searchString(q)
}

function hexToRgb(hex: string): [number, number, number] {
  const v = Number.parseInt(hex.slice(1), 16)
  return [((v >> 16) & 255) / 255, ((v >> 8) & 255) / 255, (v & 255) / 255]
}

// シェーダの Uniforms (sphere.wgsl) に書き込むデータ: vec4 x 9
export const UNIFORM_FLOATS = 36
export const MAX_SEGMENTS = 256

export interface FrameState {
  width: number // 画面の幅 (ピクセル)
  height: number // 画面の高さ (ピクセル)
  time: number // アニメーションの経過時間 (秒)
  visibility: number // 見え具合 (0 で隠す、1 で表示)
  angle: number // 今の回転角 (ラジアン)
  tilt: number // 今の回転軸の傾き (ラジアン。ドラッグの分を足したもの)
  edgeCount: number // 辺の数
  glowSigma: number // にじみのぼかしの標準偏差 (縮めたテクスチャのピクセル)
  inside: number // カメラが球の中にいる度合い (0 で外、1 で中。途中は移動中)
}

export function segmentCount(p: SphereParams): number {
  return Math.max(1, Math.min(MAX_SEGMENTS, Math.round(p.segments)))
}

export function writeSphereUniforms(p: SphereParams, f: FrameState, out: Float32Array) {
  // 外: 球の中心から camera 離れた所から、球の半径が画面の高さの radius 倍に見えるように映す
  // 中: 球の中心から、縦の視野角 fov で映す。行き来する間は位置と焦点距離を滑らかにつなぐ
  const m = f.inside
  const dist = Math.max(1.5, p.camera)
  const outFocal = dist * p.radius * f.height
  const fov = Math.max(10, Math.min(170, p.fov)) * Math.PI / 180
  const inFocal = f.height * 0.5 / Math.tan(fov / 2)
  const camZ = dist * (1 - m)
  const focal = Math.exp(Math.log(outFocal) * (1 - m) + Math.log(inFocal) * m)
  out.set([
    // screen: 幅, 高さ, 経過時間, 見え具合
    f.width,
    f.height,
    f.time,
    f.visibility,
    // view: 未使用, 回転角, 傾き, カメラの位置
    0,
    f.angle,
    f.tilt,
    camZ,
    // wobble: 頂点の揺れの大きさ, 速さ, 稲妻が走り直す回数, 辺の膨らみ
    p.wobble,
    p.wobbleSpeed,
    Math.max(0, p.strike),
    p.bulge,
    // jitter: 辺のゆらぎの大きさ, 細かさ, 速さ, 明滅
    p.jitter,
    p.jitterFreq,
    p.jitterSpeed,
    Math.max(0, Math.min(1, p.flicker)),
    // light: 芯の太さ, 頂点の大きさ, 芯の明るさ, にじみの明るさ
    // にじみはぼかすほど薄まるので、ぼかしの広さをかけて明るさをそろえる
    p.coreWidth,
    p.nodeSize,
    p.coreBright,
    p.glowBright * Math.max(f.glowSigma, 0.5) * 2,
    // misc: 分割数, 辺の数, 奥側の明るさ, 頂点の明るさ
    segmentCount(p),
    f.edgeCount,
    Math.max(0, Math.min(1, p.backDim)),
    p.nodeBright,
    // color, glow
    ...hexToRgb(p.color),
    0,
    ...hexToRgb(p.glowColor),
    0,
    // cam: 焦点距離, 中にいる度合い
    focal,
    m,
    0,
    0,
  ], 0)
}
