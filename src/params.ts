// 見た目のパラメータ。すべて URL のクエリパラメータで持ち、設定パネルから変更できる

// アピアランスの 1 項目 (Illustrator のアピアランスパネルの「線」1 本に相当)
// 下から順に重ねて描く
export interface AppearanceLayer {
  visible: boolean // 線を表示するか
  color: string // 線の色 (#rrggbb)
  gradient: boolean // 線の色を、床の模様の回る円錐グラデーションの色にするか (床の模様だけで使う)
  opacity: number // 不透明度 (0〜1)
  width: number // 線の太さの倍率
  blur: number // ぼかし半径 (線の太さに対する割合)。0 でくっきり
  blurVisible: boolean // ぼかしを表示するか (非表示ならくっきりした線になる)
  glow: boolean // 光彩 (内側) を付けているか
  glowVisible: boolean // 光彩 (内側) を表示するか
  glowColor: string // 光彩の色 (#rrggbb)
  glowOpacity: number // 光彩の不透明度 (0〜1)
  glowBlur: number // 光彩のぼかし (線の太さに対する割合)
}

// アニメーションの種類
export const ANIM_PATTERNS = [
  { id: 'none', label: '何もない (線を描かない)' },
  { id: 'grow', label: '線が伸びていく (一斉に)' },
  { id: 'sequence', label: '線が伸びていく (1 本ずつ順番に)' },
  { id: 'gather', label: '光が集まってくる (一斉に)' },
  { id: 'gatherSequence', label: '光が集まってくる (1 本ずつ順番に)' },
  { id: 'static', label: '線を常に表示 (動かない)' },
] as const
export type AnimPattern = typeof ANIM_PATTERNS[number]['id']

// イージングの種類 (シェーダの ease() と同じ順。linear のあと、曲線ごとに in / out / inOut)
export const EASINGS = [
  { id: 'linear', label: 'linear (一定の速さ)' },
  { id: 'inSine', label: 'in sine (ゆっくり始まる)' },
  { id: 'outSine', label: 'out sine (ゆっくり終わる)' },
  { id: 'inOutSine', label: 'in-out sine (ゆっくり始まり終わる)' },
  { id: 'inQuad', label: 'in quad (ゆっくり始まる)' },
  { id: 'outQuad', label: 'out quad (ゆっくり終わる)' },
  { id: 'inOutQuad', label: 'in-out quad (ゆっくり始まり終わる)' },
  { id: 'inCubic', label: 'in cubic (ゆっくり始まる)' },
  { id: 'outCubic', label: 'out cubic (ゆっくり終わる)' },
  { id: 'inOutCubic', label: 'in-out cubic (ゆっくり始まり終わる)' },
  { id: 'inQuart', label: 'in quart (ゆっくり始まる)' },
  { id: 'outQuart', label: 'out quart (ゆっくり終わる)' },
  { id: 'inOutQuart', label: 'in-out quart (ゆっくり始まり終わる)' },
  { id: 'inExpo', label: 'in expo (ゆっくり始まる)' },
  { id: 'outExpo', label: 'out expo (ゆっくり終わる)' },
  { id: 'inOutExpo', label: 'in-out expo (ゆっくり始まり終わる)' },
] as const
export type Easing = typeof EASINGS[number]['id']

export interface Params {
  pattern: AnimPattern // アニメーションの種類
  fov: number // 横方向の視野角 (度)
  projectionGray: number // 投影エリアの灰色 (0〜1)
  unlitGray: number // 投影されていない床・壁の灰色 (0〜1)
  rays: number // 放射線の本数
  offsetAngle: number // 放射線の角度オフセット (ラジアン)
  widthStart: number // 中心での線の太さ (m)
  widthGrowth: number // 1m 進むごとに増える線の太さ (m)
  blurTaps: number // 光彩付きの線をぼかすときのサンプル数 (片側)
  grow: number // 中央から天井まで伸びる時間 (秒)
  hold: number // 伸びきったまま止まる時間 (秒)
  chase: number // 中央から線が消えていく時間 (秒)
  rest: number // 消えてから次に伸び始めるまでの時間 (秒)
  stagger: number // 1 本ずつ順番に伸びるとき、最初の線から最後の線までのずれ (秒)
  growEase: Easing // 線が出てくるとき (伸びる / 集まってくる) のイージング
  chaseEase: Easing // 線が消えていくときのイージング
  artCircle: number // 床の模様 (虹色回転): 外側の円の直径 (m)
  artSquare: number // 床の模様: 正方形の一辺 (m)。同じ大きさの正方形を 45° 回して重ねる
  artWidth: number // 床の模様: パスの太さ (m)。アピアランスの太さの倍率がかかる
  artSpeed: number // 床の模様の色が回る速さ (度/秒)。正で上から見て時計回り
  artOpacity: number // 床の模様の不透明度 (0 で非表示)
  layers: AppearanceLayer[] // 光の線 (放射線) のアピアランス
  artLayers: AppearanceLayer[] // 床の模様のアピアランス (光の線とは別のオブジェクトなので別に持つ)
}

// シェーダ側の配列の大きさと合わせる
export const MAX_LAYERS = 8
export const MAX_RAYS = 64

export function defaultLayer(): AppearanceLayer {
  return {
    visible: true,
    color: '#ffffff',
    gradient: false,
    opacity: 1,
    width: 1,
    blur: 0,
    blurVisible: true,
    glow: false,
    glowVisible: true,
    glowColor: '#000000',
    glowOpacity: 0.75,
    glowBlur: 0.5,
  }
}

// 光の線の既定のアピアランス
export function defaultLightLayers(): AppearanceLayer[] {
  return [
    // 下: ぼかした白い線
    { ...defaultLayer(), opacity: 0.2, blur: 1.2 },
    // 上: 光彩 (内側) 付きの線
    { ...defaultLayer(), blur: 0.1, glow: true, glowOpacity: 0.75, glowBlur: 0.6 },
  ]
}

// 床の模様の既定のアピアランス。どちらの線も色をグラデーションにする
function defaultArtLayers(): AppearanceLayer[] {
  return [
    // 下: 太くぼかした線
    { ...defaultLayer(), gradient: true, opacity: 0.5, width: 1.4, blur: 2 },
    // 上: 光彩 (内側) 付きの線
    { ...defaultLayer(), gradient: true, blur: 0.1, glow: true, glowOpacity: 0.6, glowBlur: 0.8 },
  ]
}

export function defaultParams(): Params {
  return {
    pattern: 'grow',
    fov: 120,
    projectionGray: 0.7,
    unlitGray: 0.12,
    rays: 16,
    offsetAngle: 1 / 16,
    widthStart: 0.02,
    widthGrowth: 0.03,
    blurTaps: 1,
    grow: 1,
    hold: -0.1,
    chase: 1,
    rest: 1,
    stagger: 1,
    growEase: 'outCubic',
    chaseEase: 'inCubic',
    artCircle: 2,
    artSquare: 1.2,
    artWidth: 0.07,
    artSpeed: 60,
    artOpacity: 1,
    layers: defaultLightLayers(),
    artLayers: defaultArtLayers(),
  }
}

// 数値パラメータとクエリパラメータ名の対応
export const NUMBER_KEYS = [
  'fov',
  'projectionGray',
  'unlitGray',
  'rays',
  'offsetAngle',
  'widthStart',
  'widthGrowth',
  'blurTaps',
  'grow',
  'hold',
  'chase',
  'rest',
  'stagger',
  'artCircle',
  'artSquare',
  'artWidth',
  'artSpeed',
  'artOpacity',
] as const satisfies readonly (keyof Params)[]

// レイヤーは `layer` を重ねて書く (下から順)。床の模様のレイヤーは `artLayer` に同じ書き方で書く
//   layer=ffffff,0.2,1,1.2                  光彩なし: 色,不透明度,太さ倍率,ぼかし
//   layer=ffffff,1,1,0.1,000000,0.75,0.6    光彩あり: …,光彩の色,光彩の不透明度,光彩のぼかし
// ぼかしと光彩のぼかしは、その場所の線の太さに対する割合 (1 なら太さと同じ半径)
// 先頭に `!` を付けた項目は非表示 (値は残す)
//   色に `!` → 線ごと非表示、ぼかしに `!` → ぼかしを非表示、光彩の色に `!` → 光彩を非表示
// 色の先頭 (`!` のあと) に `~` を付けると、線の色を床の模様のグラデーションにする (色の値は残す)
//   artLayer=~ffffff,1,1,0.1,000000,0.75,0.6
const HIDDEN = '!'
const GRADIENT = '~'

function hide(v: string | number, visible: boolean): string {
  return visible ? String(v) : `${HIDDEN}${v}`
}

export function layerToString(l: AppearanceLayer): string {
  const color = `${l.gradient ? GRADIENT : ''}${l.color.replace('#', '')}`
  const base = [hide(color, l.visible), l.opacity, l.width, hide(l.blur, l.blurVisible)]
  if (l.glow)
    base.push(hide(l.glowColor.replace('#', ''), l.glowVisible), l.glowOpacity, l.glowBlur)
  return base.join(',')
}

// `!` を外した値と、表示するかどうか
function unhide(s: string | undefined): [string | undefined, boolean] {
  return s?.startsWith(HIDDEN) ? [s.slice(1), false] : [s, true]
}

function parseColor(s: string | undefined, fallback: string): string {
  return s && /^[0-9a-f]{6}$/i.test(s) ? `#${s.toLowerCase()}` : fallback
}

export function parseNum(s: string | undefined | null, fallback: number): number {
  if (s == null || s === '')
    return fallback
  const v = Number(s)
  return Number.isFinite(v) ? v : fallback
}

export function layerFromString(s: string): AppearanceLayer {
  const d = defaultLayer()
  const [rc, o, w, rb, rgc, go, gb] = s.split(',')
  const [rawColor, visible] = unhide(rc)
  const gradient = !!rawColor?.startsWith(GRADIENT)
  const c = gradient ? rawColor!.slice(1) : rawColor
  const [b, blurVisible] = unhide(rb)
  const [gc, glowVisible] = unhide(rgc)
  return {
    visible,
    color: parseColor(c, d.color),
    gradient,
    opacity: parseNum(o, d.opacity),
    width: parseNum(w, d.width),
    blur: parseNum(b, d.blur),
    blurVisible,
    glow: gc !== undefined,
    glowVisible,
    glowColor: parseColor(gc, d.glowColor),
    glowOpacity: parseNum(go, d.glowOpacity),
    glowBlur: parseNum(gb, d.glowBlur),
  }
}

export function paramsFromURL(search: string): Params {
  const q = new URLSearchParams(search)
  const p = defaultParams()
  for (const k of NUMBER_KEYS)
    p[k] = parseNum(q.get(k), p[k])
  const pattern = ANIM_PATTERNS.find(a => a.id === q.get('anim'))
  if (pattern)
    p.pattern = pattern.id
  for (const k of ['growEase', 'chaseEase'] as const) {
    const e = EASINGS.find(a => a.id === q.get(k))
    if (e)
      p[k] = e.id
  }
  // `layer` が 1 つもなければ既定のアピアランス、`layer=none` なら線なし (`artLayer` も同じ)
  const layers = q.getAll('layer')
  if (layers.length > 0)
    p.layers = layers.filter(s => s !== 'none').map(layerFromString).slice(0, MAX_LAYERS)
  const artLayers = q.getAll('artLayer')
  if (artLayers.length > 0)
    p.artLayers = artLayers.filter(s => s !== 'none').map(layerFromString).slice(0, MAX_LAYERS)
  return p
}

export function paramsToSearch(p: Params): string {
  const q = new URLSearchParams()
  q.set('anim', p.pattern)
  q.set('growEase', p.growEase)
  q.set('chaseEase', p.chaseEase)
  for (const k of NUMBER_KEYS)
    q.set(k, String(p[k]))
  if (p.layers.length === 0)
    q.append('layer', 'none')
  for (const l of p.layers)
    q.append('layer', layerToString(l))
  if (p.artLayers.length === 0)
    q.append('artLayer', 'none')
  for (const l of p.artLayers)
    q.append('artLayer', layerToString(l))
  return searchString(q)
}

// クエリパラメータを、レイヤーの区切りや印 (, ! ~) をエスケープせずに読みやすい形で書く
export function searchString(q: URLSearchParams): string {
  return `?${q.toString().replaceAll('%2C', ',').replaceAll('%21', HIDDEN).replaceAll('%7E', GRADIENT)}`
}

function hexToRgb(hex: string): [number, number, number] {
  const v = Number.parseInt(hex.slice(1), 16)
  return [((v >> 16) & 255) / 255, ((v >> 8) & 255) / 255, (v & 255) / 255]
}

// シェーダの Uniforms (shader.wgsl) の params 以降に書き込むデータ
// vec4 x 8 (全体の設定) + Layer (vec4 x 3) x MAX_LAYERS x 2 (光の線, 床の模様)
const GLOBAL_FLOATS = 32
export const LAYER_FLOATS = 12
export const PARAMS_FLOATS = GLOBAL_FLOATS + MAX_LAYERS * LAYER_FLOATS * 2

// 非表示の効果を外した、実際に描く値
export function effectiveBlur(l: AppearanceLayer): number {
  return l.blurVisible ? l.blur : 0
}

// 非表示の線を除いた、実際に描くレイヤー
export function visibleLayers(layers: AppearanceLayer[]): AppearanceLayer[] {
  return layers.slice(0, MAX_LAYERS).filter(l => l.visible)
}

// レイヤー (vec4 x 3) を書き込む
export function writeLayers(layers: AppearanceLayer[], out: Float32Array, offset: number) {
  layers.forEach((l, i) => {
    const o = offset + i * LAYER_FLOATS
    const glowOn = l.glow && l.glowVisible
    out.set([
      ...hexToRgb(l.color),
      l.opacity,
      ...hexToRgb(l.glowColor),
      glowOn ? l.glowOpacity : 0,
      effectiveBlur(l),
      l.glowBlur,
      l.width,
      l.gradient ? 1 : 0,
    ], o)
  })
}

// artAngle: 床の模様の色の回転角 (ラジアン)。速さを途中で変えても飛ばないよう、呼び出し側で積算する
export function writeParams(p: Params, out: Float32Array, offset: number, artAngle: number) {
  const layers = visibleLayers(p.layers)
  const maxBlur = Math.max(0, ...layers.map(effectiveBlur))
  const maxWidth = Math.max(1, ...layers.map(l => l.width))
  const artLayers = visibleLayers(p.artLayers)
  out.set([
    // look: 投影エリアの灰色, 投影されていない灰色, レイヤー数, 放射線の本数
    p.projectionGray,
    p.unlitGray,
    layers.length,
    Math.max(0, Math.min(MAX_RAYS, Math.round(p.rays))),
    // line: 中心での太さ, 増える太さ, 角度オフセット, 光彩付きの線のぼかしサンプル数
    p.widthStart,
    p.widthGrowth,
    p.offsetAngle,
    Math.max(1, Math.round(p.blurTaps)),
    // anim: 伸びる, 止まる, 消える, 休む
    p.grow,
    p.hold,
    p.chase,
    p.rest,
    // extra: 線を飛ばす判定用に、全レイヤーで一番大きいぼかしと太さの倍率、アニメーションの種類、順番のずれ
    maxBlur,
    maxWidth,
    ANIM_PATTERNS.findIndex(a => a.id === p.pattern),
    p.stagger,
    // ease: 出てくるとき・消えていくときのイージング
    EASINGS.findIndex(e => e.id === p.growEase),
    EASINGS.findIndex(e => e.id === p.chaseEase),
    0,
    0,
    // art: 床の模様の円の直径, 正方形の一辺, パスの太さ, 不透明度
    p.artCircle,
    p.artSquare,
    p.artWidth,
    p.artOpacity,
    // artAnim: 床の模様の色の回転角
    artAngle,
    0,
    0,
    0,
    // artInfo: 床の模様のレイヤー数, 一番大きいぼかし, 一番大きい太さの倍率
    artLayers.length,
    Math.max(0, ...artLayers.map(effectiveBlur)),
    Math.max(1, ...artLayers.map(l => l.width)),
    0,
  ], offset)
  writeLayers(layers, out, offset + GLOBAL_FLOATS)
  writeLayers(artLayers, out, offset + GLOBAL_FLOATS + MAX_LAYERS * LAYER_FLOATS)
}
