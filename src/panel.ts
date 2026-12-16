import type { Params } from './params'
import { ANIM_PATTERNS, defaultParams } from './params'
import { appearanceSection, button, easeSelect, el, numberInput, row, section } from './ui'

type NumberKey = { [K in keyof Params]: Params[K] extends number ? K : never }[keyof Params]

// 全体の設定の入力欄: [キー, ラベル, 刻み]
const GLOBAL_FIELDS: { title: string, fields: [NumberKey, string, number][] }[] = [
  {
    title: '表示',
    fields: [
      ['fov', '視野角 (横, 度)', 1],
      ['projectionGray', '投影エリアの灰色', 0.01],
      ['unlitGray', '投影外の灰色', 0.01],
    ],
  },
  {
    title: '放射線',
    fields: [
      ['rays', '本数', 1],
      ['offsetAngle', '角度オフセット (rad)', 0.01],
      ['widthStart', '中心での太さ (m)', 0.005],
      ['widthGrowth', '1m ごとに増える太さ (m)', 0.005],
      ['blurTaps', '光彩付きのぼかしサンプル数', 1],
    ],
  },
  {
    title: 'アニメーション (秒)',
    fields: [
      ['grow', '伸びる', 0.1],
      ['hold', '止まる', 0.1],
      ['chase', '消える', 0.1],
      ['rest', '休む', 0.1],
      ['stagger', '順番のずれ (1 本ずつのとき)', 0.1],
    ],
  },
  {
    title: '床の模様 (虹色回転)',
    fields: [
      ['artCircle', '円の直径 (m)', 0.05],
      ['artSquare', '正方形の一辺 (m)', 0.05],
      ['artWidth', 'パスの太さ (m)', 0.005],
      ['artSpeed', '色が回る速さ (度/秒)', 1],
      ['artOpacity', '不透明度 (0 で非表示)', 0.05],
    ],
  },
]

// 設定パネル。値を変えるたびに onChange を呼ぶ
export function createPanel(params: Params, onChange: () => void) {
  const panel = el('aside', { id: 'panel', className: 'mdst-ui' })
  const toggle = el('button', { id: 'panel-toggle', type: 'button', textContent: '設定', className: 'mdst-button mdst-button--sm mdst-button--solid' })
  toggle.addEventListener('click', () => panel.classList.toggle('open'))
  document.body.append(toggle, panel)

  function render() {
    panel.replaceChildren()

    for (const group of GLOBAL_FIELDS) {
      const rows: Node[] = []
      // アニメーションの種類
      if (group.title.startsWith('アニメーション')) {
        const select = el('select', { className: 'mdst-dropdown mdst-dropdown--sm' }, ANIM_PATTERNS.map(a =>
          el('option', { value: a.id, textContent: a.label, selected: a.id === params.pattern })))
        select.addEventListener('change', () => {
          params.pattern = select.value as Params['pattern']
          onChange()
        })
        rows.push(row('種類', select))
        // 出てくるとき・消えていくときのイージング
        for (const [key, label] of [['growEase', '入りのイージング'], ['chaseEase', '消えるときのイージング']] as const) {
          rows.push(row(label, easeSelect(params[key], (v) => {
            params[key] = v
            onChange()
          })))
        }
      }
      for (const [key, label, step] of group.fields) {
        rows.push(row(label, numberInput(params[key], step, (v) => {
          params[key] = v
          onChange()
        })))
      }
      panel.append(section(group.title, rows))
    }

    // アピアランス: 光の線と床の模様は別のオブジェクトなので、別々に持つ
    panel.append(
      appearanceSection('アピアランス: 光の線 (上ほど手前)', params.layers, onChange, render),
      appearanceSection('アピアランス: 床の模様 (上ほど手前)', params.artLayers, onChange, render, true),
    )

    panel.append(button('すべて初期値に戻す', () => {
      Object.assign(params, defaultParams())
      onChange()
      render()
    }, 'full'))
  }

  render()
  return { render }
}
