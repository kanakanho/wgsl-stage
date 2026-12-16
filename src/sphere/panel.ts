// sphere の設定パネル。P キーで開閉する
import type { SphereParams } from './params'
import { button, colorInput, el, numberInput, row, section, switchInput } from '../ui'
import { defaultSphereParams } from './params'

type NumberKey = { [K in keyof SphereParams]: SphereParams[K] extends number ? K : never }[keyof SphereParams]

// 数値の入力欄: [キー, ラベル, 刻み]
const FIELDS: { title: string, fields: [NumberKey, string, number][] }[] = [
  {
    title: '球',
    fields: [
      ['radius', '半径 (画面の高さに対する割合)', 0.01],
      ['rotate', '回転の速さ (度 / 秒)', 1],
      ['tilt', '回転軸の傾き (度)', 1],
      ['camera', '外から見るカメラの距離 (半径の何倍)', 0.1],
      ['fov', '中から見る視野角 (度)', 1],
      ['move', '外と中を行き来する時間 (秒)', 0.1],
      ['backDim', '奥側の明るさ (0〜1)', 0.05],
    ],
  },
  {
    title: '頂点の動き',
    fields: [
      ['wobble', '動き回る大きさ (半径に対する割合)', 0.01],
      ['wobbleSpeed', '動き回る速さ', 0.1],
    ],
  },
  {
    title: '辺 (稲妻)',
    fields: [
      ['bulge', '膨らみ (0 で直線、1 で球面)', 0.1],
      ['jitter', 'ゆらぎの大きさ (辺の長さに対する割合)', 0.01],
      ['jitterFreq', '折れ曲がりの細かさ', 0.5],
      ['jitterSpeed', 'ゆらぎの速さ', 0.1],
      ['strike', '走り直す回数 / 秒 (0 で滑らか)', 1],
      ['flicker', '明滅の強さ (0〜1)', 0.05],
      ['segments', '1 本の分割数', 1],
    ],
  },
  {
    title: '光',
    fields: [
      ['coreWidth', '芯の太さ (画面の高さに対する割合)', 0.0005],
      ['coreBright', '芯の明るさ', 0.1],
      ['nodeSize', '頂点の大きさ (画面の高さに対する割合)', 0.001],
      ['nodeBright', '頂点の明るさ', 0.1],
      ['glowWidth', 'にじみの広がり (画面の高さに対する割合)', 0.002],
      ['glowBright', 'にじみの明るさ', 0.1],
      ['fade', 'H キーで隠す / 出す時間 (秒)', 0.1],
    ],
  },
]

const KEY_HELP = 'ドラッグ: 視点を回す / P: このパネル / C: カメラを球の中・外へ / H: 隠す・出す / Space: 一時停止 / F: 全画面'

export function createSpherePanel(params: SphereParams, onChange: () => void) {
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
      if (group.title === '球') {
        rows.unshift(row('カメラを球の中に入れる (C)', switchInput(params.inside, (v) => {
          params.inside = v
          onChange()
        })))
      }
      if (group.title === '光') {
        for (const [key, label] of [['color', '芯の色'], ['glowColor', 'にじみの色']] as const) {
          rows.push(row(label, colorInput(params[key], (v) => {
            params[key] = v
            onChange()
          })))
        }
        rows.push(row('開いたとき隠しておく', switchInput(params.hidden, (v) => {
          params.hidden = v
          onChange()
        })))
      }
      panel.append(section(group.title, rows))
    }

    panel.append(button('すべて初期値に戻す', () => {
      Object.assign(params, defaultSphereParams())
      onChange()
      render()
    }, 'full'))
  }
  render()

  return {
    // パネルの外で値を変えたとき (キー操作など) に、表示を合わせる
    render,
    toggle() {
      panel.classList.toggle('open')
    },
    close() {
      panel.classList.remove('open')
    },
  }
}
