// lines の設定パネル。P キーで開閉する (普段は画面いっぱいに線だけを映すので隠しておく)
import type { LinesParams } from './params'
import { appearanceSection, button, easeSelect, el, numberInput, row, section, switchInput } from '../ui'
import { defaultLinesParams } from './params'

type NumberKey = { [K in keyof LinesParams]: LinesParams[K] extends number ? K : never }[keyof LinesParams]

// 数値の入力欄: [キー, ラベル, 刻み]
const FIELDS: { title: string, fields: [NumberKey, string, number][] }[] = [
  {
    title: '光の線',
    fields: [
      ['count', '同時に出る本数', 1],
      ['width', '太さ (画面の高さに対する割合)', 0.002],
      ['tilt', '傾きの最大 (度)', 1],
      ['spreadX', '出る位置のばらつき (0〜1)', 0.05],
      ['spreadT', '出るタイミングのばらつき (0〜1)', 0.05],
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
      ['fade', 'H キーで隠す / 出す時間', 0.1],
    ],
  },
  {
    title: '線の端の不透明度',
    fields: [
      ['headOpacity', '先端の不透明度 (1 で変えない)', 0.05],
      ['headFade', '先端からかける長さ (画面の高さに対する割合)', 0.05],
      ['tailOpacity', '終端の不透明度 (1 で変えない)', 0.05],
      ['tailFade', '終端からかける長さ (画面の高さに対する割合)', 0.05],
    ],
  },
  {
    title: '背景画像',
    fields: [
      ['bgBrightness', '明るさ', 0.05],
      ['bgX', '右へずらす (画面の幅に対する割合)', 0.01],
      ['bgY', '上へずらす (画面の高さに対する割合)', 0.01],
      ['bgScale', '拡大率 (1 で画面いっぱい)', 0.05],
    ],
  },
]

const KEY_HELP = 'P: このパネル / H: 線を隠す・出す / Space: 一時停止 / F: 全画面'

export function createLinesPanel(params: LinesParams, onChange: () => void) {
  const panel = el('aside', { id: 'panel', className: 'mdst-ui' })
  document.body.append(panel)

  function render() {
    panel.replaceChildren(el('p', { className: 'keys', textContent: KEY_HELP }))

    for (const group of FIELDS) {
      const rows: Node[] = []
      for (const [key, label, step] of group.fields) {
        rows.push(row(label, numberInput(params[key], step, (v) => {
          params[key] = v
          onChange()
        })))
      }
      if (group.title.startsWith('アニメーション')) {
        for (const [key, label] of [['growEase', '伸びるときのイージング'], ['chaseEase', '消えるときのイージング']] as const) {
          rows.push(row(label, easeSelect(params[key], (v) => {
            params[key] = v
            onChange()
          })))
        }
        rows.push(row('開いたとき線を隠しておく', switchInput(params.hidden, (v) => {
          params.hidden = v
          onChange()
        })))
      }
      panel.append(section(group.title, rows))
    }

    panel.append(appearanceSection('アピアランス: 光の線 (上ほど手前)', params.layers, onChange, render))

    panel.append(button('すべて初期値に戻す', () => {
      Object.assign(params, defaultLinesParams())
      onChange()
      render()
    }, 'full'))
  }
  render()

  return {
    toggle() {
      panel.classList.toggle('open')
    },
    close() {
      panel.classList.remove('open')
    },
  }
}
