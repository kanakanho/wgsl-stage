// 画面いっぱいに、ランダムな位置から上へ伸びる光の線を描くページ
// キー操作: P で設定パネルの開閉、H で線を隠す / 出す、スペースでアニメーションを一時停止、F で全画面表示の切り替え
import lineSource from '../shader/line.wgsl?raw'
import shaderSource from '../shader/lines.wgsl?raw'
import bgUrl from './night.jpg'
import { isTyping } from '../ui'
import { createLinesPanel } from './panel'
import { linesParamsFromURL, linesParamsToSearch, UNIFORM_FLOATS, writeLinesUniforms } from './params'

async function loadImage(device: GPUDevice, url: string): Promise<GPUTexture> {
  const blob = await (await fetch(url)).blob()
  const bitmap = await createImageBitmap(blob, { colorSpaceConversion: 'none' })
  const texture = device.createTexture({
    size: [bitmap.width, bitmap.height],
    format: 'rgba8unorm',
    usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST | GPUTextureUsage.RENDER_ATTACHMENT,
  })
  device.queue.copyExternalImageToTexture({ source: bitmap }, { texture }, [bitmap.width, bitmap.height])
  return texture
}

async function main() {
  const canvas = document.createElement('canvas')
  document.getElementById('app')!.appendChild(canvas)

  const adapter = await navigator.gpu?.requestAdapter()
  if (!adapter) {
    console.error('WebGPU is not supported on this browser.')
    return
  }
  const device = await adapter.requestDevice()
  const context = canvas.getContext('webgpu') as GPUCanvasContext
  const format = navigator.gpu.getPreferredCanvasFormat()
  context.configure({ device, format, alphaMode: 'opaque' })

  // 見た目のパラメータ: URL のクエリパラメータから読み、設定パネルで変えたら URL に書き戻す
  const params = linesParamsFromURL(location.search)
  const panel = createLinesPanel(params, () => {
    history.replaceState(null, '', linesParamsToSearch(params))
  })
  const bg = await loadImage(device, bgUrl)

  const module = device.createShaderModule({ code: lineSource + shaderSource })
  const pipeline = device.createRenderPipeline({
    layout: 'auto',
    vertex: { module, entryPoint: 'vs_main' },
    fragment: { module, entryPoint: 'fs_main', targets: [{ format }] },
    primitive: { topology: 'triangle-list' },
  })

  const uniformData = new Float32Array(UNIFORM_FLOATS)
  const uniformBuffer = device.createBuffer({
    size: uniformData.byteLength,
    usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
  })
  const bindGroup = device.createBindGroup({
    layout: pipeline.getBindGroupLayout(0),
    entries: [
      { binding: 0, resource: { buffer: uniformBuffer } },
      { binding: 1, resource: device.createSampler({ magFilter: 'linear', minFilter: 'linear' }) },
      { binding: 2, resource: bg.createView() },
    ],
  })

  function resize() {
    canvas.width = Math.max(1, Math.floor(window.innerWidth * devicePixelRatio))
    canvas.height = Math.max(1, Math.floor(window.innerHeight * devicePixelRatio))
  }
  resize()
  window.addEventListener('resize', resize)

  // 線の見え具合。H キーで目標を切り替え、fade 秒かけて近づける
  let shown = !params.hidden
  let fadeT = shown ? 1 : 0 // 0〜1 (線形)
  let paused = false
  window.addEventListener('keydown', (e) => {
    if (e.repeat || e.metaKey || e.ctrlKey || e.altKey)
      return
    if (e.code === 'Escape') {
      panel.close()
      ;(document.activeElement as HTMLElement | null)?.blur()
      return
    }
    // パネルの入力欄に打っているときは、ほかのキー操作をしない
    if (isTyping(e))
      return
    if (e.code === 'KeyP') {
      panel.toggle()
    }
    else if (e.code === 'KeyH') {
      shown = !shown
    }
    else if (e.code === 'Space') {
      e.preventDefault()
      paused = !paused
    }
    else if (e.code === 'KeyF') {
      if (document.fullscreenElement)
        document.exitFullscreen()
      else
        document.documentElement.requestFullscreen()
    }
  })

  let last = performance.now()
  let time = 0
  function frame(now: number) {
    const elapsed = (now - last) / 1000
    last = now
    if (!paused)
      time += elapsed
    // フレームが遅れても fade 秒で消え終わるよう、経過時間をそのまま使う
    const step = params.fade > 0 ? elapsed / params.fade : 1
    fadeT = Math.max(0, Math.min(1, fadeT + (shown ? step : -step)))
    // 入りと消えを滑らかにする
    const visibility = fadeT * fadeT * (3 - 2 * fadeT)

    writeLinesUniforms(params, {
      width: canvas.width,
      height: canvas.height,
      time,
      visibility,
      bgAspect: bg.width / bg.height,
    }, uniformData)
    device.queue.writeBuffer(uniformBuffer, 0, uniformData)

    const encoder = device.createCommandEncoder()
    const pass = encoder.beginRenderPass({
      colorAttachments: [{
        view: context.getCurrentTexture().createView(),
        clearValue: { r: 0, g: 0, b: 0, a: 1 },
        loadOp: 'clear',
        storeOp: 'store',
      }],
    })
    pass.setPipeline(pipeline)
    pass.setBindGroup(0, bindGroup)
    pass.draw(3)
    pass.end()
    device.queue.submit([encoder.finish()])
    requestAnimationFrame(frame)
  }
  requestAnimationFrame(frame)
}

main()
