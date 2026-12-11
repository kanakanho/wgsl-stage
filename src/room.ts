// 部屋と投影エリアの寸法 (単位: m)
// 座標系: x = 横 (左右), y = 高さ, z = 縦 (奥行き)。部屋の中心が x=0, z=0、床が y=0。
// 奥 (前面の壁) が z = -DEPTH/2、手前が z = +DEPTH/2。
export const ROOM = {
  width: 8, // 横
  depth: 6, // 縦
  height: 3, // 高さ
}

// 投影エリア
// - 床: 縦4 x 横8 (部屋の奥行きの中央。奥と手前に 1m ずつ余白)
// - 左右の壁: 縦4 (床の投影エリアと同じ範囲) x 高さ wallYMin〜wallYMax
const PROJECTION_DEPTH = 4
export const PROJECTION = {
  zMin: -PROJECTION_DEPTH / 2,
  zMax: PROJECTION_DEPTH / 2,
  wallYMin: 0.5,
  wallYMax: 2.5,
}

// 内向き法線つきの部屋の箱 (床・天井・4 面の壁)。頂点は [x, y, z, nx, ny, nz]
export function buildRoomMesh(): { vertices: Float32Array, indices: Uint16Array } {
  const hw = ROOM.width / 2
  const hd = ROOM.depth / 2
  const h = ROOM.height

  // 各面: 4 頂点 + 内向き法線
  const faces: { p: [number, number, number][], n: [number, number, number] }[] = [
    // 床
    { p: [[-hw, 0, -hd], [hw, 0, -hd], [hw, 0, hd], [-hw, 0, hd]], n: [0, 1, 0] },
    // 天井
    { p: [[-hw, h, -hd], [-hw, h, hd], [hw, h, hd], [hw, h, -hd]], n: [0, -1, 0] },
    // 奥の壁 (z = -hd)
    { p: [[-hw, 0, -hd], [-hw, h, -hd], [hw, h, -hd], [hw, 0, -hd]], n: [0, 0, 1] },
    // 手前の壁 (z = +hd)
    { p: [[-hw, 0, hd], [hw, 0, hd], [hw, h, hd], [-hw, h, hd]], n: [0, 0, -1] },
    // 左の壁 (x = -hw)
    { p: [[-hw, 0, -hd], [-hw, 0, hd], [-hw, h, hd], [-hw, h, -hd]], n: [1, 0, 0] },
    // 右の壁 (x = +hw)
    { p: [[hw, 0, -hd], [hw, h, -hd], [hw, h, hd], [hw, 0, hd]], n: [-1, 0, 0] },
  ]

  const vertices: number[] = []
  const indices: number[] = []
  faces.forEach((face, i) => {
    for (const p of face.p)
      vertices.push(...p, ...face.n)
    const b = i * 4
    indices.push(b, b + 1, b + 2, b, b + 2, b + 3)
  })

  return { vertices: new Float32Array(vertices), indices: new Uint16Array(indices) }
}
