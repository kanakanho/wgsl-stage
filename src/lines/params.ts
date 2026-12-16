// 画面いっぱいの「下から上へ伸びる光の線」の見た目のパラメータ。URL のクエリパラメータで指定する
// 光の線の色の決め方 (アピアランス) は stage と同じ `layer` の書き方 (src/params.ts を参照)

import type { AppearanceLayer, Easing } from '../params'
import {
  defaultLightLayers,
  EASINGS,
  effectiveBlur,
  LAYER_FLOATS,
  layerFromString,
  layerToString,
  MAX_LAYERS,
  parseNum,
  searchString,
  visibleLayers,
  writeLayers,
} from '../params'

export interface LinesParams {
  count: number // 同時に出ている線の本数
  width: number // 線の太さ (画面の高さに対する割合)
  tilt: number // 線の傾きの最大 (度)。-tilt〜tilt の間でランダムに傾ける
  spreadX: number // 線が出る位置のばらつき (0 で決まった散らばり方、1 でとなりの線との間隔の半分までずらす)
  spreadT: number // 線が出るタイミングのばらつき (0 で等間隔、1 でとなりの線との間隔の半分までずらす)
  grow: number // 下から上まで伸びる時間 (秒)
  hold: number // 伸びきったまま止まる時間 (秒)
  chase: number // 下から線が消えていく時間 (秒)
  rest: number // 消えてから次の線が出るまでの時間 (秒)
  growEase: Easing // 線が伸びるときのイージング
  chaseEase: Easing // 線が消えていくときのイージング
  headOpacity: number // 先端 (伸びていく側の端) の不透明度。先端から headFade の長さで 1 になる (1 なら変えない)
  headFade: number // 先端から不透明度をかける長さ (画面の高さに対する割合)
  tailOpacity: number // 終端 (消えていく側の端) の不透明度。終端から tailFade の長さで 1 になる (1 なら変えない)
  tailFade: number // 終端から不透明度をかける長さ (画面の高さに対する割合)
  blurTaps: number // 光彩付きの線をぼかすときのサンプル数 (片側)
  fade: number // キーで線を隠す / 出すときにかける時間 (秒)
  bgBrightness: number // 背景画像の明るさ (0 で真っ黒)
  bgX: number // 背景画像を右へずらす量 (画面の幅に対する割合)
  bgY: number // 背景画像を上へずらす量 (画面の高さに対する割合)
  bgScale: number // 背景画像の拡大率 (1 で画面いっぱい。はみ出た所は切り、足りない所は黒)
  hidden: boolean // 最初から線を隠しておくか
  layers: AppearanceLayer[] // 光の線のアピアランス (下から順に重ねる)
}

const MAX_COUNT = 64

export function defaultLinesParams(): LinesParams {
  return {
    count: 5,
    width: 0.022,
    tilt: 30,
    spreadX: 0.6,
    spreadT: 0.6,
    grow: 1.5,
    hold: 0.5,
    chase: 1.5,
    rest: 1,
    growEase: 'outCubic',
    chaseEase: 'inCubic',
    headOpacity: 0,
    headFade: 0.4,
    tailOpacity: 0,
    tailFade: 0.4,
    blurTaps: 1,
    fade: 0.6,
    bgBrightness: 1,
    bgX: 0,
    bgY: 0,
    bgScale: 1,
    hidden: false,
    layers: defaultLightLayers(),
  }
}

const NUMBER_KEYS = [
  'count',
  'width',
  'tilt',
  'spreadX',
  'spreadT',
  'grow',
  'hold',
  'chase',
  'rest',
  'headOpacity',
  'headFade',
  'tailOpacity',
  'tailFade',
  'blurTaps',
  'fade',
  'bgBrightness',
  'bgX',
  'bgY',
  'bgScale',
] as const satisfies readonly (keyof LinesParams)[]

export function linesParamsFromURL(search: string): LinesParams {
  const q = new URLSearchParams(search)
  const p = defaultLinesParams()
  for (const k of NUMBER_KEYS)
    p[k] = parseNum(q.get(k), p[k])
  for (const k of ['growEase', 'chaseEase'] as const) {
    const e = EASINGS.find(a => a.id === q.get(k))
    if (e)
      p[k] = e.id
  }
  p.hidden = q.get('hidden') === '1'
  // `layer` が 1 つもなければ既定のアピアランス、`layer=none` なら線なし
  const layers = q.getAll('layer')
  if (layers.length > 0)
    p.layers = layers.filter(s => s !== 'none').map(layerFromString).slice(0, MAX_LAYERS)
  return p
}

export function linesParamsToSearch(p: LinesParams): string {
  const q = new URLSearchParams()
  q.set('growEase', p.growEase)
  q.set('chaseEase', p.chaseEase)
  for (const k of NUMBER_KEYS)
    q.set(k, String(p[k]))
  if (p.hidden)
    q.set('hidden', '1')
  if (p.layers.length === 0)
    q.append('layer', 'none')
  for (const l of p.layers)
    q.append('layer', layerToString(l))
  return searchString(q)
}

// シェーダの Uniforms (lines.wgsl) に書き込むデータ: vec4 x 8 + Layer (vec4 x 3) x MAX_LAYERS
const GLOBAL_FLOATS = 32
export const UNIFORM_FLOATS = GLOBAL_FLOATS + MAX_LAYERS * LAYER_FLOATS

export interface FrameState {
  width: number // 画面の幅 (ピクセル)
  height: number // 画面の高さ (ピクセル)
  time: number // アニメーションの経過時間 (秒)
  visibility: number // 線の見え具合 (0 で隠す、1 で表示)
  bgAspect: number // 背景画像の横 / 縦
}

export function writeLinesUniforms(p: LinesParams, f: FrameState, out: Float32Array) {
  const layers = visibleLayers(p.layers)
  out.set([
    // screen: 幅, 高さ (ピクセル), 経過時間, 線の見え具合
    f.width,
    f.height,
    f.time,
    f.visibility,
    // bg: 背景画像の横 / 縦, 明るさ, 線の本数, 光彩付きの線のぼかしサンプル数
    f.bgAspect,
    p.bgBrightness,
    Math.max(0, Math.min(MAX_COUNT, Math.round(p.count))),
    Math.max(1, Math.round(p.blurTaps)),
    // shape: 線の太さ, 傾きの最大 (ラジアン), 全レイヤーで一番大きいぼかし, 一番大きい太さの倍率
    p.width,
    p.tilt * Math.PI / 180,
    Math.max(0, ...layers.map(effectiveBlur)),
    Math.max(1, ...layers.map(l => l.width)),
    // anim: 伸びる, 止まる, 消える, 休む
    p.grow,
    p.hold,
    p.chase,
    p.rest,
    // ease: 伸びるとき・消えるときのイージング, レイヤー数
    EASINGS.findIndex(e => e.id === p.growEase),
    EASINGS.findIndex(e => e.id === p.chaseEase),
    layers.length,
    0,
    // bgPos: 背景画像のずれ (横, 縦), 拡大率
    p.bgX,
    p.bgY,
    p.bgScale,
    0,
    // fade: 先端の不透明度, 終端の不透明度, 先端・終端から不透明度をかける長さ
    p.headOpacity,
    p.tailOpacity,
    p.headFade,
    p.tailFade,
    // spread: 位置のばらつき, タイミングのばらつき
    p.spreadX,
    p.spreadT,
    0,
    0,
  ], 0)
  writeLayers(layers, out, GLOBAL_FLOATS)
}
