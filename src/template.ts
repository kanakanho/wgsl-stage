import type { Vec3 } from './math/mat'
import { createArtResources } from './art'
import { lookAt, multiply, perspective } from './math/mat'
import { createPanel } from './panel'
import { PARAMS_FLOATS, paramsFromURL, paramsToSearch, writeParams } from './params'
import { buildRoomMesh, PROJECTION, ROOM } from './room'
import shaderSource from './shader/shader.wgsl?raw'

// mat4x4f + vec4f (room) + vec4f (proj) + 見た目のパラメータ (params.ts)
const PARAMS_OFFSET = 16 + 4 + 4 // float 単位
const UNIFORM_SIZE = (PARAMS_OFFSET + PARAMS_FLOATS) * 4

// 入力欄に文字を打っているときはキー操作を無視する
function isTyping(e: KeyboardEvent): boolean {
  const t = e.target as HTMLElement | null
  return !!t && (t.tagName === 'INPUT' || t.tagName === 'SELECT' || t.tagName === 'TEXTAREA')
}

function buildRenderBundle(
  gpuDevice: GPUDevice,
  pipeline: GPURenderPipeline,
  bindGroup: GPUBindGroup,
  vertexBuffer: GPUBuffer,
  indexBuffer: GPUBuffer,
  indexCount: number,
  presentationFormat: GPUTextureFormat,
  multiSampleCount: number,
): GPURenderBundle {
  const encoder = gpuDevice.createRenderBundleEncoder({
    colorFormats: [presentationFormat],
    depthStencilFormat: 'depth24plus',
    sampleCount: multiSampleCount,
  })
  encoder.setPipeline(pipeline)
  encoder.setBindGroup(0, bindGroup)
  encoder.setVertexBuffer(0, vertexBuffer)
  encoder.setIndexBuffer(indexBuffer, 'uint16')
  encoder.drawIndexed(indexCount)
  return encoder.finish()
}

// 部屋の中を見回すためのカメラ (ドラッグで視点回転、WASD/矢印で移動、Q/E で上下、上下スクロールで前後、スペースでアニメーションを一時停止)
function createCamera(canvas: HTMLCanvasElement) {
  const state = {
    pos: [0, 1.6, ROOM.depth / 2 - 0.3] as Vec3,
    yaw: 0, // 0 で奥 (-z) を向く
    pitch: -0.1,
  }
  const keys = new Set<string>()
  let dragging = false
  let wheelForward = 0 // 次のフレームで前後に動かす距離 (m)

  canvas.addEventListener('pointerdown', (e) => {
    dragging = true
    canvas.setPointerCapture(e.pointerId)
  })
  canvas.addEventListener('pointerup', () => (dragging = false))
  canvas.addEventListener('pointermove', (e) => {
    if (!dragging)
      return
    state.yaw += e.movementX * 0.004
    state.pitch = Math.max(-1.5, Math.min(1.5, state.pitch - e.movementY * 0.004))
  })
  canvas.addEventListener('wheel', (e) => {
    e.preventDefault()
    // 行単位 (deltaMode=1) のマウスもあるのでピクセルに換算する
    const dy = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY
    // 上スクロール (deltaY < 0) で前進
    wheelForward -= dy * 0.003
  }, { passive: false })
  window.addEventListener('keydown', (e) => {
    if (!isTyping(e))
      keys.add(e.key.toLowerCase())
  })
  window.addEventListener('keyup', e => keys.delete(e.key.toLowerCase()))

  function update(dt: number) {
    const speed = 2 * dt
    const fwd: Vec3 = [Math.sin(state.yaw), 0, -Math.cos(state.yaw)]
    const right: Vec3 = [Math.cos(state.yaw), 0, Math.sin(state.yaw)]
    let f = 0
    let r = 0
    let up = 0
    if (keys.has('w') || keys.has('arrowup'))
      f += 1
    if (keys.has('s') || keys.has('arrowdown'))
      f -= 1
    if (keys.has('d') || keys.has('arrowright'))
      r += 1
    if (keys.has('a') || keys.has('arrowleft'))
      r -= 1
    if (keys.has('e'))
      up += 1
    if (keys.has('q'))
      up -= 1

    const m = 0.1 // 壁にめり込まないための余白
    const p = state.pos
    const wf = wheelForward
    wheelForward = 0
    p[0] = clamp(p[0] + (fwd[0] * f + right[0] * r) * speed + fwd[0] * wf, -ROOM.width / 2 + m, ROOM.width / 2 - m)
    p[1] = clamp(p[1] + up * speed, m, ROOM.height - m)
    p[2] = clamp(p[2] + (fwd[2] * f + right[2] * r) * speed + fwd[2] * wf, -ROOM.depth / 2 + m, ROOM.depth / 2 - m)
  }

  function view(): Float32Array {
    const cp = Math.cos(state.pitch)
    const dir: Vec3 = [Math.sin(state.yaw) * cp, Math.sin(state.pitch), -Math.cos(state.yaw) * cp]
    const p = state.pos
    return lookAt(p, [p[0] + dir[0], p[1] + dir[1], p[2] + dir[2]], [0, 1, 0])
  }

  return { update, view }
}

function clamp(v: number, lo: number, hi: number) {
  return Math.min(hi, Math.max(lo, v))
}

export default function template(
  canvas: HTMLCanvasElement,
  gpuDevice: GPUDevice,
  context: GPUCanvasContext,
  presentationFormat: GPUTextureFormat,
) {
  const multiSampleCount = 4

  const shaderModule = gpuDevice.createShaderModule({ code: shaderSource })

  const pipeline = gpuDevice.createRenderPipeline({
    layout: 'auto',
    vertex: {
      module: shaderModule,
      entryPoint: 'vs_main',
      buffers: [{
        arrayStride: 6 * 4,
        attributes: [
          { shaderLocation: 0, offset: 0, format: 'float32x3' }, // position
          { shaderLocation: 1, offset: 3 * 4, format: 'float32x3' }, // normal
        ],
      }],
    },
    fragment: {
      module: shaderModule,
      entryPoint: 'fs_main',
      targets: [{ format: presentationFormat }],
    },
    primitive: {
      topology: 'triangle-list',
      cullMode: 'none',
    },
    depthStencil: {
      format: 'depth24plus',
      depthWriteEnabled: true,
      depthCompare: 'less',
    },
    multisample: {
      count: multiSampleCount,
    },
  })

  // 部屋のメッシュ
  const mesh = buildRoomMesh()
  const vertexBuffer = gpuDevice.createBuffer({
    size: mesh.vertices.byteLength,
    usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST,
  })
  gpuDevice.queue.writeBuffer(vertexBuffer, 0, mesh.vertices)
  const indexBuffer = gpuDevice.createBuffer({
    size: mesh.indices.byteLength, // 36 * 2 = 72 bytes (4 の倍数)
    usage: GPUBufferUsage.INDEX | GPUBufferUsage.COPY_DST,
  })
  gpuDevice.queue.writeBuffer(indexBuffer, 0, mesh.indices)

  // ユニフォーム
  const uniformBuffer = gpuDevice.createBuffer({
    size: UNIFORM_SIZE,
    usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
  })
  const uniformData = new Float32Array(UNIFORM_SIZE / 4)
  // 床の模様 (虹色回転) のテクスチャ
  const art = createArtResources(gpuDevice)
  const bindGroup = gpuDevice.createBindGroup({
    layout: pipeline.getBindGroupLayout(0),
    entries: [
      { binding: 0, resource: { buffer: uniformBuffer } },
      { binding: 1, resource: art.sampler },
      { binding: 2, resource: art.gradient.createView() },
    ],
  })

  const renderBundle = buildRenderBundle(
    gpuDevice,
    pipeline,
    bindGroup,
    vertexBuffer,
    indexBuffer,
    mesh.indices.length,
    presentationFormat,
    multiSampleCount,
  )

  // MSAA / 深度テクスチャ (ウィンドウサイズ変更時に作り直す)
  let msaaTexture: GPUTexture | undefined
  let depthTexture: GPUTexture | undefined
  function resizeTargets() {
    // 描画エリア (#app) の大きさに合わせる。PC 幅では設定パネルの分だけ狭い
    const area = canvas.parentElement!
    const w = area.clientWidth
    const h = area.clientHeight
    canvas.width = Math.max(1, Math.floor(w * devicePixelRatio))
    canvas.height = Math.max(1, Math.floor(h * devicePixelRatio))
    canvas.style.width = `${w}px`
    canvas.style.height = `${h}px`
    msaaTexture?.destroy()
    depthTexture?.destroy()
    msaaTexture = gpuDevice.createTexture({
      size: [canvas.width, canvas.height],
      sampleCount: multiSampleCount,
      format: presentationFormat,
      usage: GPUTextureUsage.RENDER_ATTACHMENT,
    })
    depthTexture = gpuDevice.createTexture({
      size: [canvas.width, canvas.height],
      sampleCount: multiSampleCount,
      format: 'depth24plus',
      usage: GPUTextureUsage.RENDER_ATTACHMENT,
    })
  }
  resizeTargets()
  // ウィンドウの大きさだけでなく、パネルの表示切り替えで描画エリアが変わったときも作り直す
  new ResizeObserver(resizeTargets).observe(canvas.parentElement!)

  // 見た目のパラメータ: URL のクエリパラメータから読み、設定パネルで変えたら URL に書き戻す
  const params = paramsFromURL(location.search)
  createPanel(params, () => {
    history.replaceState(null, '', paramsToSearch(params))
  })

  const camera = createCamera(canvas)
  let last = performance.now()
  // アニメーションの経過時間 (秒)。スペースキーで一時停止 / 再開
  let animTime = 0
  // 床の模様の色の回転角 (ラジアン)
  let artAngle = 0
  let paused = false
  window.addEventListener('keydown', (e) => {
    if (e.code === 'Space' && !e.repeat && !isTyping(e)) {
      e.preventDefault()
      paused = !paused
    }
  })

  function frame(now: number) {
    const elapsed = (now - last) / 1000
    const dt = Math.min(0.1, elapsed)
    last = now
    if (!paused) {
      animTime += elapsed
      artAngle = (artAngle + params.artSpeed * Math.PI / 180 * elapsed) % (Math.PI * 2)
    }
    camera.update(dt)

    const aspect = canvas.width / canvas.height
    // 横方向の視野角から、縦の視野角を画面の縦横比で計算する
    const fovy = 2 * Math.atan(Math.tan(params.fov * Math.PI / 360) / aspect)
    const proj = perspective(fovy, aspect, 0.05, 50)
    uniformData.set(multiply(proj, camera.view()), 0)
    uniformData.set([ROOM.width, ROOM.depth, ROOM.height, animTime], 16)
    uniformData.set([PROJECTION.zMin, PROJECTION.zMax, PROJECTION.wallYMin, PROJECTION.wallYMax], 20)
    writeParams(params, uniformData, PARAMS_OFFSET, artAngle)
    gpuDevice.queue.writeBuffer(uniformBuffer, 0, uniformData)

    const commandEncoder = gpuDevice.createCommandEncoder()
    const passEncoder = commandEncoder.beginRenderPass({
      colorAttachments: [
        {
          view: msaaTexture!.createView(),
          resolveTarget: context.getCurrentTexture().createView(),
          clearValue: { r: 0, g: 0, b: 0, a: 1 },
          loadOp: 'clear',
          storeOp: 'store',
        },
      ],
      depthStencilAttachment: {
        view: depthTexture!.createView(),
        depthClearValue: 1.0,
        depthLoadOp: 'clear',
        depthStoreOp: 'store',
      },
    })

    passEncoder.executeBundles([renderBundle])
    passEncoder.end()

    gpuDevice.queue.submit([commandEncoder.finish()])
    requestAnimationFrame(frame)
  }

  requestAnimationFrame(frame)
}
