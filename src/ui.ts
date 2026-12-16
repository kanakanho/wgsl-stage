// 設定パネルの部品。stage (panel.ts) と lines (lines/panel.ts) で共通に使う
import type { AppearanceLayer, Easing } from './params'
import { defaultLayer, EASINGS, MAX_LAYERS } from './params'
// 見た目は modest-ui (https://modest-ui.com/) を使う。CSS だけのライブラリで、.mdst-ui の中に効く
import 'mdst-ui/dist/modest-ui.css'
import './panel.css'

export function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props: Partial<HTMLElementTagNameMap[K]> = {},
  children: (Node | string)[] = [],
): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag)
  Object.assign(e, props)
  e.append(...children)
  return e
}

export function button(text: string, onClick: () => void, extraClass = ''): HTMLButtonElement {
  const b = el('button', { type: 'button', textContent: text, className: `mdst-button mdst-button--sm ${extraClass}`.trim() })
  b.addEventListener('click', onClick)
  return b
}

export function numberInput(value: number, step: number, onInput: (v: number) => void): HTMLInputElement {
  const input = el('input', { type: 'number', step: String(step), value: String(value), className: 'mdst-input' })
  input.addEventListener('input', () => {
    const v = input.valueAsNumber
    if (Number.isFinite(v))
      onInput(v)
  })
  return input
}

export function colorInput(value: string, onInput: (v: string) => void): HTMLInputElement {
  const input = el('input', { type: 'color', value, className: 'mdst-input mdst-input--square' })
  input.addEventListener('input', () => onInput(input.value))
  return input
}

// オン / オフのスイッチ
export function switchInput(checked: boolean, onToggle: (v: boolean) => void, title = ''): HTMLInputElement {
  const input = el('input', { type: 'checkbox', checked, title, className: 'mdst-input mdst-input--pill' })
  input.setAttribute('role', 'switch')
  if (title)
    input.setAttribute('aria-label', title)
  input.addEventListener('change', () => onToggle(input.checked))
  return input
}

// 表示 / 非表示の切り替えスイッチ (Illustrator のアピアランスパネルの目のアイコン)
function eyeToggle(visible: boolean, title: string, onToggle: (v: boolean) => void): HTMLInputElement {
  const input = switchInput(visible, onToggle, title)
  input.classList.add('eye')
  return input
}

// イージングの選択欄
export function easeSelect(value: Easing, onSelect: (v: Easing) => void): HTMLSelectElement {
  const select = el('select', { className: 'mdst-dropdown mdst-dropdown--sm' }, EASINGS.map(e =>
    el('option', { value: e.id, textContent: e.label, selected: e.id === value })))
  select.addEventListener('change', () => onSelect(select.value as Easing))
  return select
}

// 折りたためるセクション
export function section(title: string, children: Node[]): HTMLDetailsElement {
  return el('details', { className: 'mdst-details mdst-details--sm', open: true }, [
    el('summary', { textContent: title }),
    el('div', { className: 'section-body' }, children),
  ])
}

export function row(label: string, input: HTMLElement): HTMLLabelElement {
  return el('label', { className: 'row' }, [el('span', {}, [label]), input])
}

// 入力欄に文字を打っているときはキー操作を無視する
export function isTyping(e: KeyboardEvent): boolean {
  const t = e.target as HTMLElement | null
  return !!t && (t.tagName === 'INPUT' || t.tagName === 'SELECT' || t.tagName === 'TEXTAREA')
}

// アピアランス (上に表示した項目ほど上に重なる。Illustrator のアピアランスパネルと同じ並び)
// onChange: 値を変えたとき、rerender: 線の追加・削除・並べ替えなどで、パネルを作り直すとき
// allowGradient: 線の色を床の模様のグラデーションにする選択肢を出すか
export function appearanceSection(
  title: string,
  layers: AppearanceLayer[],
  onChange: () => void,
  rerender: () => void,
  allowGradient = false,
): HTMLDetailsElement {
  const addButton = button('+ 線を追加', () => {
    layers.push(defaultLayer())
    onChange()
    rerender()
  }, 'mdst-button--solid full')
  addButton.disabled = layers.length >= MAX_LAYERS
  const cards: Node[] = [addButton]
  for (let i = layers.length - 1; i >= 0; i--)
    cards.push(layerCard(layers, i))
  return section(title, cards)

  function move(from: number, to: number) {
    const [l] = layers.splice(from, 1)
    layers.splice(to, 0, l)
    onChange()
    rerender()
  }

  function layerCard(layers: AppearanceLayer[], index: number): HTMLElement {
    const layer = layers[index]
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
    const up = button('↑', () => move(index, index + 1), 'mdst-button--borderless')
    up.title = '手前へ'
    up.disabled = index === layers.length - 1
    const down = button('↓', () => move(index, index - 1), 'mdst-button--borderless')
    down.title = '奥へ'
    down.disabled = index === 0
    const remove = button('削除', () => {
      layers.splice(index, 1)
      onChange()
      rerender()
    }, 'mdst-button--borderless mdst-danger')
    card.append(el('div', { className: 'mdst-card__header layer-head' }, [eye, el('strong', {}, [`線 ${index + 1}`]), up, down, remove]))

    const body = el('div', { className: 'mdst-card__body' })
    card.append(body)
    const color = colorInput(layer.color, v => set('color', v))
    if (allowGradient) {
      // グラデーションにしている間は、色の指定は使わない
      color.disabled = layer.gradient
      body.append(row('色をグラデーションにする', switchInput(layer.gradient, (v) => {
        set('gradient', v)
        color.disabled = v
      })))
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
        rerender()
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
        rerender()
      }, 'full'))
    }
    return card
  }
}
