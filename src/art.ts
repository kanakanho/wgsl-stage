// 床に置く「虹色回転」の模様 (https://rainbow-rotate.netlify.app/ と同じ見た目)
// 形はシェーダ (shader.wgsl の artDistance) で描き、線の色に回る円錐グラデーションの色を掛ける

// 元画像の角度ごとの色から作った円錐グラデーション (0° = 奥、上から見て時計回り)
// i 番目の色は (i + 0.5) x 360° / 色の数 の位置に置く
const COLORS = [
  '#81a9aa',
  '#7eaba6',
  '#7cb1a5',
  '#75ada1',
  '#70b0a2',
  '#67afa3',
  '#62b3a8',
  '#55b0ac',
  '#4fb0af',
  '#49acae',
  '#4babab',
  '#56ada9',
  '#59a6a2',
  '#67a59f',
  '#6fa19a',
  '#7ca7a3',
  '#769aa6',
  '#8197a6',
  '#8d9db1',
  '#9b82a5',
  '#a579a1',
  '#a2729c',
  '#a8759d',
  '#a9729d',
  '#b077a2',
  '#ac7ca4',
  '#aa86aa',
  '#a589ae',
  '#9783ab',
  '#8e82af',
  '#8580ac',
  '#8486af',
  '#818bad',
  '#8392b1',
  '#829aad',
  '#82a3ab',
]

// グラデーションを 1 行のテクスチャにする。横に繰り返して線形補間すれば、CSS の conic-gradient と同じ色になる
function createGradientTexture(device: GPUDevice): GPUTexture {
  const data = new Uint8Array(COLORS.length * 4)
  COLORS.forEach((c, i) => {
    const v = Number.parseInt(c.slice(1), 16)
    data.set([(v >> 16) & 255, (v >> 8) & 255, v & 255, 255], i * 4)
  })
  const texture = device.createTexture({
    size: [COLORS.length, 1],
    format: 'rgba8unorm',
    usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST,
  })
  device.queue.writeTexture({ texture }, data, { bytesPerRow: COLORS.length * 4 }, [COLORS.length, 1])
  return texture
}

export function createArtResources(device: GPUDevice) {
  return {
    gradient: createGradientTexture(device),
    // 横は 1 周でつながるように繰り返す
    sampler: device.createSampler({
      addressModeU: 'repeat',
      addressModeV: 'clamp-to-edge',
      magFilter: 'linear',
      minFilter: 'linear',
    }),
  }
}
