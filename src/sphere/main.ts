// サッカーボールの頂点と辺だけが、雷のように光りながら揺らぐページ
// キー操作: P で設定パネルの開閉、C でカメラを球の中・外へ、H で隠す / 出す、スペースでアニメーションを一時停止、F で全画面表示の切り替え
// ドラッグで視点を回す (外では球をつかんで回し、中では周りを見回す)。離すと少し惰性で回る
import shaderSource from '../shader/sphere.wgsl?raw'
import { isTyping } from '../ui'
import { soccerBall } from './geometry'
import { createSpherePanel } from './panel'
import { segmentCount, sphereParamsFromURL, sphereParamsToSearch, UNIFORM_FLOATS, writeSphereUniforms } from './params'

// 光の明るさだけを持つ、足し合わせ・max で重ねられる浮動小数のテクスチャ
const HDR_FORMAT: GPUTextureFormat = 'rgba16float'
// にじみは 1/4 の解像度で作る
const DOWN = 4
const MAX_BLUR_TAPS = 64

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
  const params = sphereParamsFromURL(location.search)
  const panel = createSpherePanel(params, () => {
    history.replaceState(null, '', sphereParamsToSearch(params))
  })

  const ball = soccerBall()
  const vertexBuffer = device.createBuffer({ size: ball.vertices.byteLength, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST })
  device.queue.writeBuffer(vertexBuffer, 0, ball.vertices)
  const edgeBuffer = device.createBuffer({ size: ball.edges.byteLength, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST })
  device.queue.writeBuffer(edgeBuffer, 0, ball.edges)

  const uniformData = new Float32Array(UNIFORM_FLOATS)
  const uniformBuffer = device.createBuffer({ size: uniformData.byteLength, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST })
  // 横・縦のぼかしの設定
  const blurBuffers = [0, 1].map(() => device.createBuffer({ size: 16, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST }))
  const sampler = device.createSampler({ magFilter: 'linear', minFilter: 'linear', addressModeU: 'clamp-to-edge', addressModeV: 'clamp-to-edge' })

  const module = device.createShaderModule({ code: shaderSource })
  // 辺は max で重ねる (折れ線のつなぎ目が二重に明るくならないように)、頂点は足し合わせる
  const maxBlend: GPUBlendState = {
    color: { operation: 'max', srcFactor: 'one', dstFactor: 'one' },
    alpha: { operation: 'max', srcFactor: 'one', dstFactor: 'one' },
  }
  const addBlend: GPUBlendState = {
    color: { operation: 'add', srcFactor: 'one', dstFactor: 'one' },
    alpha: { operation: 'add', srcFactor: 'one', dstFactor: 'one' },
  }
  const linePipeline = device.createRenderPipeline({
    layout: 'auto',
    vertex: { module, entryPoint: 'vs_line' },
    fragment: { module, entryPoint: 'fs_line', targets: [{ format: HDR_FORMAT, blend: maxBlend }] },
  })
  const nodePipeline = device.createRenderPipeline({
    layout: 'auto',
    vertex: { module, entryPoint: 'vs_node' },
    fragment: { module, entryPoint: 'fs_node', targets: [{ format: HDR_FORMAT, blend: addBlend }] },
  })
  const fullPipeline = (entryPoint: string, target: GPUTextureFormat) => device.createRenderPipeline({
    layout: 'auto',
    vertex: { module, entryPoint: 'vs_full' },
    fragment: { module, entryPoint, targets: [{ format: target }] },
  })
  const downPipeline = fullPipeline('fs_down', HDR_FORMAT)
  const blurPipeline = fullPipeline('fs_blur', HDR_FORMAT)
  const compositePipeline = fullPipeline('fs_composite', format)

  const lineBindGroup = device.createBindGroup({
    layout: linePipeline.getBindGroupLayout(0),
    entries: [
      { binding: 0, resource: { buffer: uniformBuffer } },
      { binding: 1, resource: { buffer: vertexBuffer } },
      { binding: 2, resource: { buffer: edgeBuffer } },
    ],
  })
  const nodeBindGroup = device.createBindGroup({
    layout: nodePipeline.getBindGroupLayout(0),
    entries: [
      { binding: 0, resource: { buffer: uniformBuffer } },
      { binding: 1, resource: { buffer: vertexBuffer } },
    ],
  })

  // 画面の大きさで作り直すテクスチャと、それを読むバインドグループ
  let scene: GPUTexture | undefined
  let glowA: GPUTexture | undefined
  let glowB: GPUTexture | undefined
  let downBindGroup: GPUBindGroup
  let blurBindGroups: GPUBindGroup[]
  let compositeBindGroup: GPUBindGroup

  function hdrTexture(w: number, h: number) {
    return device.createTexture({
      size: [w, h],
      format: HDR_FORMAT,
      usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING,
    })
  }

  function resize() {
    canvas.width = Math.max(1, Math.floor(window.innerWidth * devicePixelRatio))
    canvas.height = Math.max(1, Math.floor(window.innerHeight * devicePixelRatio))
    scene?.destroy()
    glowA?.destroy()
    glowB?.destroy()
    scene = hdrTexture(canvas.width, canvas.height)
    const gw = Math.max(1, Math.ceil(canvas.width / DOWN))
    const gh = Math.max(1, Math.ceil(canvas.height / DOWN))
    glowA = hdrTexture(gw, gh)
    glowB = hdrTexture(gw, gh)

    downBindGroup = device.createBindGroup({
      layout: downPipeline.getBindGroupLayout(0),
      entries: [
        { binding: 3, resource: sampler },
        { binding: 4, resource: scene.createView() },
      ],
    })
    // 横: glowA → glowB、縦: glowB → glowA
    blurBindGroups = [[glowA, blurBuffers[0]], [glowB, blurBuffers[1]]].map(([src, buf]) => device.createBindGroup({
      layout: blurPipeline.getBindGroupLayout(0),
      entries: [
        { binding: 3, resource: sampler },
        { binding: 4, resource: (src as GPUTexture).createView() },
        { binding: 6, resource: { buffer: buf as GPUBuffer } },
      ],
    }))
    compositeBindGroup = device.createBindGroup({
      layout: compositePipeline.getBindGroupLayout(0),
      entries: [
        { binding: 0, resource: { buffer: uniformBuffer } },
        { binding: 3, resource: sampler },
        { binding: 4, resource: scene.createView() },
        { binding: 5, resource: glowA.createView() },
      ],
    })
  }
  resize()
  window.addEventListener('resize', resize)

  // 見え具合。H キーで目標を切り替え、fade 秒かけて近づける
  let shown = !params.hidden
  let fadeT = shown ? 1 : 0 // 0〜1 (線形)
  let paused = false
  // カメラが球の中にいる度合い。params.inside を目標に、move 秒かけて近づける
  let insideT = params.inside ? 1 : 0 // 0〜1 (線形)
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
    else if (e.code === 'KeyC') {
      params.inside = !params.inside
      history.replaceState(null, '', sphereParamsToSearch(params))
      panel.render()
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

  // ドラッグで足す回転 (ラジアン)。yaw は縦軸まわり、pitch は横軸まわり (回転軸の傾きに足す)
  let yaw = 0
  let pitch = 0
  // 離したあとの惰性の速さ (ラジアン / 秒)
  let yawVel = 0
  let pitchVel = 0
  let inside = insideT * insideT * (3 - 2 * insideT)
  let drag: { id: number, x: number, y: number, t: number } | undefined
  const PITCH_LIMIT = Math.PI / 2 - 0.01
  const INERTIA_DECAY = 4 // 惰性が弱まる速さ (1 / 秒)

  // 1 CSS ピクセルあたりの回転角。外では画面の高さぶんで半回転、中では視野角ぶん (つかんだ所がカーソルについてくる)
  function dragRate(): number {
    const fov = Math.max(10, Math.min(170, params.fov)) * Math.PI / 180
    return (Math.PI * (1 - inside) + fov * inside) / Math.max(1, window.innerHeight)
  }
  // 中から見るときは、見えている面が球の奥側になるので向きを逆にする
  function dragSign(): number {
    return inside > 0.5 ? -1 : 1
  }

  canvas.addEventListener('pointerdown', (e) => {
    if (drag || e.button !== 0)
      return
    canvas.setPointerCapture(e.pointerId)
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY, t: e.timeStamp }
    yawVel = 0
    pitchVel = 0
  })
  canvas.addEventListener('pointermove', (e) => {
    if (!drag || e.pointerId !== drag.id)
      return
    const k = dragRate() * dragSign()
    const dYaw = (e.clientX - drag.x) * k
    const dPitch = (e.clientY - drag.y) * k
    yaw += dYaw
    pitch += dPitch
    // 惰性の速さは、直近の動きを少しならして求める
    const dt = Math.max((e.timeStamp - drag.t) / 1000, 1e-3)
    yawVel = yawVel * 0.5 + dYaw / dt * 0.5
    pitchVel = pitchVel * 0.5 + dPitch / dt * 0.5
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY, t: e.timeStamp }
  })
  const endDrag = (e: PointerEvent) => {
    if (!drag || e.pointerId !== drag.id)
      return
    // 止めてから離したときは惰性をつけない
    if (e.timeStamp - drag.t > 80) {
      yawVel = 0
      pitchVel = 0
    }
    drag = undefined
  }
  canvas.addEventListener('pointerup', endDrag)
  canvas.addEventListener('pointercancel', endDrag)

  const blurData = new Float32Array(4)
  let last = performance.now()
  let time = 0
  let angle = 0
  function frame(now: number) {
    const elapsed = (now - last) / 1000
    last = now
    if (!paused) {
      // タブを裏にしていた間などで大きく飛ばないよう、動きの時間は 1 フレーム 0.1 秒までにする
      const dt = Math.min(elapsed, 0.1)
      time += dt
      angle += params.rotate * Math.PI / 180 * dt
    }
    // 隠す / 出す・カメラの移動は、フレームが遅れても決めた秒数で終わるよう、経過時間をそのまま使う
    const step = params.fade > 0 ? elapsed / params.fade : 1
    fadeT = Math.max(0, Math.min(1, fadeT + (shown ? step : -step)))
    const visibility = fadeT * fadeT * (3 - 2 * fadeT)
    const moveStep = params.move > 0 ? elapsed / params.move : 1
    insideT = Math.max(0, Math.min(1, insideT + (params.inside ? moveStep : -moveStep)))
    inside = insideT * insideT * (3 - 2 * insideT)

    // ドラッグを離したあとの惰性
    if (!drag) {
      const dt = Math.min(elapsed, 0.1)
      yaw += yawVel * dt
      pitch += pitchVel * dt
      const decay = Math.exp(-INERTIA_DECAY * dt)
      yawVel *= decay
      pitchVel *= decay
    }
    // 真上・真下を越えてひっくり返らないようにする
    const baseTilt = params.tilt * Math.PI / 180
    pitch = Math.max(-PITCH_LIMIT - baseTilt, Math.min(PITCH_LIMIT - baseTilt, pitch))

    const gw = glowA!.width
    const gh = glowA!.height
    // にじみの広がりを、縮めたテクスチャのピクセルに直す
    const sigma = Math.max(0.5, params.glowWidth * canvas.height / DOWN)
    const taps = Math.min(MAX_BLUR_TAPS, Math.ceil(sigma * 2.5))
    blurData.set([1 / gw, 0, sigma, taps])
    device.queue.writeBuffer(blurBuffers[0], 0, blurData)
    blurData.set([0, 1 / gh, sigma, taps])
    device.queue.writeBuffer(blurBuffers[1], 0, blurData)

    writeSphereUniforms(params, {
      width: canvas.width,
      height: canvas.height,
      time,
      visibility,
      angle: angle + yaw,
      tilt: baseTilt + pitch,
      edgeCount: ball.edgeCount,
      glowSigma: sigma,
      inside,
    }, uniformData)
    device.queue.writeBuffer(uniformBuffer, 0, uniformData)

    const encoder = device.createCommandEncoder()
    const clear = { r: 0, g: 0, b: 0, a: 1 }

    // 1. 辺と頂点の明るさ
    const scenePass = encoder.beginRenderPass({
      colorAttachments: [{ view: scene!.createView(), clearValue: clear, loadOp: 'clear', storeOp: 'store' }],
    })
    scenePass.setPipeline(linePipeline)
    scenePass.setBindGroup(0, lineBindGroup)
    scenePass.draw(6, ball.edgeCount * segmentCount(params))
    scenePass.setPipeline(nodePipeline)
    scenePass.setBindGroup(0, nodeBindGroup)
    scenePass.draw(6, ball.vertexCount)
    scenePass.end()

    // 2. にじみ: 縮めて、横・縦にぼかす
    const fullPass = (target: GPUTexture | GPUTextureView, pipeline: GPURenderPipeline, bindGroup: GPUBindGroup) => {
      const pass = encoder.beginRenderPass({
        colorAttachments: [{
          view: target instanceof GPUTexture ? target.createView() : target,
          clearValue: clear,
          loadOp: 'clear',
          storeOp: 'store',
        }],
      })
      pass.setPipeline(pipeline)
      pass.setBindGroup(0, bindGroup)
      pass.draw(3)
      pass.end()
    }
    fullPass(glowA!, downPipeline, downBindGroup)
    fullPass(glowB!, blurPipeline, blurBindGroups[0])
    fullPass(glowA!, blurPipeline, blurBindGroups[1])

    // 3. 色を付けて画面に出す
    fullPass(context.getCurrentTexture().createView(), compositePipeline, compositeBindGroup)

    device.queue.submit([encoder.finish()])
    requestAnimationFrame(frame)
  }
  requestAnimationFrame(frame)
}

main()
