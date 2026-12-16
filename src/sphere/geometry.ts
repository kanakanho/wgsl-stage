// サッカーボール (切頂二十面体) の頂点と辺を作る
// 頂点 60 個・辺 90 本。頂点は半径 1 の球の上に置く

const PHI = (1 + Math.sqrt(5)) / 2

export interface SoccerBall {
  vertices: Float32Array // vec4 (xyz と 0) x 頂点数
  edges: Uint32Array // 頂点番号 2 つ x 辺の数
  vertexCount: number
  edgeCount: number
}

export function soccerBall(): SoccerBall {
  // (0, ±1, ±3φ), (±1, ±(2+φ), ±2φ), (±φ, ±2, ±(2φ+1)) の偶置換すべて。辺の長さは 2 になる
  const bases: [number, number, number][] = [
    [0, 1, 3 * PHI],
    [1, 2 + PHI, 2 * PHI],
    [PHI, 2, 2 * PHI + 1],
  ]
  const points: [number, number, number][] = []
  const seen = new Set<string>()
  for (const [a, b, c] of bases) {
    for (const [x, y, z] of [[a, b, c], [b, c, a], [c, a, b]]) {
      for (let s = 0; s < 8; s++) {
        const p: [number, number, number] = [
          s & 1 ? -x : x,
          s & 2 ? -y : y,
          s & 4 ? -z : z,
        ]
        const key = p.map(v => v.toFixed(6)).join(',')
        if (seen.has(key))
          continue // 0 の符号違いは同じ点
        seen.add(key)
        points.push(p)
      }
    }
  }

  const edges: number[] = []
  for (let i = 0; i < points.length; i++) {
    for (let j = i + 1; j < points.length; j++) {
      const d = Math.hypot(points[i][0] - points[j][0], points[i][1] - points[j][1], points[i][2] - points[j][2])
      if (Math.abs(d - 2) < 1e-4)
        edges.push(i, j)
    }
  }

  const vertices = new Float32Array(points.length * 4)
  points.forEach((p, i) => {
    const len = Math.hypot(...p)
    vertices.set([p[0] / len, p[1] / len, p[2] / len, 0], i * 4)
  })
  return { vertices, edges: new Uint32Array(edges), vertexCount: points.length, edgeCount: edges.length / 2 }
}
