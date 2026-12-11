import shaderSource from './shader/shader.wgsl?raw'

function buildRenderBundle(
  gpuDevice: GPUDevice,
  pipeline: GPURenderPipeline,
  presentationFormat: GPUTextureFormat,
  multiSampleCount: number,
): GPURenderBundle {
  const renderBundleDescriptor: GPURenderBundleEncoderDescriptor = {
    colorFormats: [presentationFormat],
    depthStencilFormat: 'depth24plus',
    sampleCount: multiSampleCount,
  }

  const encoder = gpuDevice.createRenderBundleEncoder(renderBundleDescriptor)
  encoder.setPipeline(pipeline)
  return encoder.finish()
}

export default function template(
  canvas: HTMLCanvasElement,
  gpuDevice: GPUDevice,
  context: GPUCanvasContext,
  presentationFormat: GPUTextureFormat,
) {
  const multiSampleCount = 4

  const shaderModule = gpuDevice.createShaderModule({ code: shaderSource })

  // レンダリングパイプラインの作成
  const pipeline = gpuDevice.createRenderPipeline({
    layout: 'auto',
    vertex: {
      module: shaderModule,
      entryPoint: 'vs_main',
    },
    fragment: {
      module: shaderModule,
      entryPoint: 'fs_main',
      targets: [{ format: presentationFormat }],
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

  // MSAA（マルチサンプルアンチエイリアシング）のための設定
  const msaaTexture = gpuDevice.createTexture({
    size: [canvas.width, canvas.height],
    sampleCount: multiSampleCount,
    format: presentationFormat,

    usage: GPUTextureUsage.RENDER_ATTACHMENT,
  })
  const msaaView = msaaTexture.createView()

  // 深度バッファの作成
  // 深度バッファは、物体の前後関係を正しく描画するために使用される
  const depthTexture = gpuDevice.createTexture({
    size: [canvas.width, canvas.height],
    sampleCount: multiSampleCount,
    format: 'depth24plus',
    usage: GPUTextureUsage.RENDER_ATTACHMENT,
  })
  const depthView = depthTexture.createView()

  const renderBundle = buildRenderBundle(
    gpuDevice,
    pipeline,
    presentationFormat,
    multiSampleCount,
  )

  // フレームごとの描画処理
  function frame() {
    // コマンドエンコーダーの作成
    const commandEncoder = gpuDevice.createCommandEncoder()
    const passEncoder = commandEncoder.beginRenderPass({
      // 描画先のテクスチャ
      colorAttachments: [
        {
          // 描画先のテクスチャビュー。MSAAを使用する場合は、マルチサンプル用のテクスチャビューを指定する
          view: msaaView,

          // GPURenderPassColorAttachment#viewがマルチサンプルの場合、
          // このカラーアタッチメントの解決された出力を受け取るテクスチャサブリソースを記述するGPUTextureViewです。
          resolveTarget: context.getCurrentTexture().createView(),

          // クリアカラーの設定
          clearValue: { r: 1.0, g: 1.0, b: 1.0, a: 1 },
          loadOp: 'clear',
          storeOp: 'store',
        },
      ],
      // 深度バッファの設定
      depthStencilAttachment: {
        view: depthView,
        depthClearValue: 1.0,
        depthLoadOp: 'clear',
        depthStoreOp: 'store',
      },
    })

    // レンダーバンドルの実行
    passEncoder.executeBundles([renderBundle])
    passEncoder.end()

    // コマンドの送信
    gpuDevice.queue.submit([commandEncoder.finish()])
    requestAnimationFrame(frame)
  }

  requestAnimationFrame(frame)
}
