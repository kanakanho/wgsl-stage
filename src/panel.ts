import type { AppearanceLayer, Params } from './params'
import { ANIM_PATTERNS, defaultLayer, defaultParams, EASINGS, MAX_LAYERS } from './params'
// 見た目は modest-ui (https://modest-ui.com/) を使う。CSS だけのライブラリで、.mdst-ui の中に効く
import 'mdst-ui/dist/modest-ui.css'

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

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props: Partial<HTMLElementTagNameMap[K]> = {},
  children: (Node | string)[] = [],
): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag)
  Object.assign(e, props)
  e.append(...children)
  return e
}

function button(text: string, onClick: () => void, extraClass = ''): HTMLButtonElement {
  const b = el('button', { type: 'button', textContent: text, className: `mdst-button mdst-button--sm ${extraClass}`.trim() })
  b.addEventListener('click', onClick)
  return b
}

function numberInput(value: number, step: number, onInput: (v: number) => void): HTMLInputElement {
  const input = el('input', { type: 'number', step: String(step), value: String(value), className: 'mdst-input' })
  input.addEventListener('input', () => {
    const v = input.valueAsNumber
    if (Number.isFinite(v))
      onInput(v)
  })
  return input
}

function colorInput(value: string, onInput: (v: string) => void): HTMLInputElement {
  const input = el('input', { type: 'color', value, className: 'mdst-input mdst-input--square' })
  input.addEventListener('input', () => onInput(input.value))
  return input
}

// 表示 / 非表示の切り替えスイッチ (Illustrator のアピアランスパネルの目のアイコン)
function eyeToggle(visible: boolean, title: string, onToggle: (v: boolean) => void): HTMLInputElement {
  const input = el('input', { type: 'checkbox', checked: visible, title, className: 'mdst-input mdst-input--pill eye' })
  input.setAttribute('role', 'switch')
  input.setAttribute('aria-label', title)
  input.addEventListener('change', () => onToggle(input.checked))
  return input
}

// 折りたためるセクション
function section(title: string, children: Node[]): HTMLDetailsElement {
  return el('details', { className: 'mdst-details mdst-details--sm', open: true }, [
    el('summary', { textContent: title }),
    el('div', { className: 'section-body' }, children),
  ])
}

function row(label: string, input: HTMLElement): HTMLLabelElement {
  return el('label', { className: 'row' }, [el('span', {}, [label]), input])
}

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
          const easeSelect = el('select', { className: 'mdst-dropdown mdst-dropdown--sm' }, EASINGS.map(e =>
            el('option', { value: e.id, textContent: e.label, selected: e.id === params[key] })))
          easeSelect.addEventListener('change', () => {
            params[key] = easeSelect.value as Params[typeof key]
            onChange()
          })
          rows.push(row(label, easeSelect))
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
      appearanceSection('アピアランス: 光の線 (上ほど手前)', params.layers),
      appearanceSection('アピアランス: 床の模様 (上ほど手前)', params.artLayers, true),
    )

    panel.append(button('すべて初期値に戻す', () => {
      Object.assign(params, defaultParams())
      onChange()
      render()
    }, 'full'))
  }

  // アピアランス (上に表示した項目ほど上に重なる。Illustrator のアピアランスパネルと同じ並び)
  // allowGradient: 線の色を床の模様のグラデーションにする選択肢を出すか
  function appearanceSection(title: string, layers: AppearanceLayer[], allowGradient = false): HTMLDetailsElement {
    const addButton = button('+ 線を追加', () => {
      layers.push(defaultLayer())
      onChange()
      render()
    }, 'mdst-button--solid full')
    addButton.disabled = layers.length >= MAX_LAYERS
    const cards: Node[] = [addButton]
    for (let i = layers.length - 1; i >= 0; i--)
      cards.push(layerCard(layers, layers[i], i, allowGradient))
    return section(title, cards)
  }

  function layerCard(layers: AppearanceLayer[], layer: AppearanceLayer, index: number, allowGradient: boolean): HTMLElement {
    const card = el('div', { className: 'mdst-card mdst-card--sm layer' })
    card.classList.toggle('hidden', !layer.visible)
    const set = <K extends keyof AppearanceLayer>(k: K, v: AppearanceLayer[K]) => {
      layer[k] = v
      onChange()
    }

    // 表示切り替え・並べ替え・削除
    const eye = eyeToggle(layer.visible, '線を表示', (v) => {
      set('visible', v)
      card.classList.toggle('hidden', !v)
    })
    const up = button('↑', () => move(layers, index, index + 1), 'mdst-button--borderless')
    up.title = '手前へ'
    up.disabled = index === layers.length - 1
    const down = button('↓', () => move(layers, index, index - 1), 'mdst-button--borderless')
    down.title = '奥へ'
    down.disabled = index === 0
    const remove = button('削除', () => {
      layers.splice(index, 1)
      onChange()
      render()
    }, 'mdst-button--borderless mdst-danger')
    card.append(el('div', { className: 'mdst-card__header layer-head' }, [eye, el('strong', {}, [`線 ${index + 1}`]), up, down, remove]))

    const body = el('div', { className: 'mdst-card__body' })
    card.append(body)
    const color = colorInput(layer.color, v => set('color', v))
    if (allowGradient) {
      // グラデーションにしている間は、色の指定は使わない
      color.disabled = layer.gradient
      const gradient = el('input', { type: 'checkbox', checked: layer.gradient, className: 'mdst-input mdst-input--pill' })
      gradient.setAttribute('role', 'switch')
      gradient.addEventListener('change', () => {
        set('gradient', gradient.checked)
        color.disabled = gradient.checked
      })
      body.append(row('色をグラデーションにする', gradient))
    }
    body.append(
      row('色', color),
      row('不透明度', numberInput(layer.opacity, 0.05, v => set('opacity', v))),
      row('太さの倍率', numberInput(layer.width, 0.1, v => set('width', v))),
    )

    // 効果: ぼかし
    const blurEffect = el('div', { className: 'effect' })
    blurEffect.classList.toggle('hidden', !layer.blurVisible)
    blurEffect.append(
      el('div', { className: 'effect-head' }, [
        eyeToggle(layer.blurVisible, 'ぼかしを表示', (v) => {
          set('blurVisible', v)
          blurEffect.classList.toggle('hidden', !v)
        }),
        el('span', {}, ['ぼかし']),
      ]),
      row('半径 (太さの何倍)', numberInput(layer.blur, 0.1, v => set('blur', v))),
    )
    body.append(blurEffect)

    // 効果: 光彩 (内側)
    if (layer.glow) {
      const glowEffect = el('div', { className: 'effect' })
      glowEffect.classList.toggle('hidden', !layer.glowVisible)
      const removeGlow = button('削除', () => {
        set('glow', false)
        render()
      }, 'mdst-button--borderless mdst-danger')
      glowEffect.append(
        el('div', { className: 'effect-head' }, [
          eyeToggle(layer.glowVisible, '光彩を表示', (v) => {
            set('glowVisible', v)
            glowEffect.classList.toggle('hidden', !v)
          }),
          el('span', {}, ['光彩 (内側)']),
          removeGlow,
        ]),
        row('色', colorInput(layer.glowColor, v => set('glowColor', v))),
        row('不透明度', numberInput(layer.glowOpacity, 0.05, v => set('glowOpacity', v))),
        row('ぼかし (太さの何倍)', numberInput(layer.glowBlur, 0.1, v => set('glowBlur', v))),
      )
      body.append(glowEffect)
    }
    else {
      body.append(button('+ 光彩 (内側) を追加', () => {
        layer.glow = true
        layer.glowVisible = true
        onChange()
        render()
      }, 'full'))
    }
    return card
  }

  function move(layers: AppearanceLayer[], from: number, to: number) {
    const [l] = layers.splice(from, 1)
    layers.splice(to, 0, l)
    onChange()
    render()
  }

  render()
  return { render }
}
