export function validEdges(edges: number[], rows: number) {
  return (
    Array.isArray(edges) &&
    rows >= 1 &&
    rows <= 500 &&
    edges.length === rows + 1 &&
    edges[0] === 0 &&
    edges[rows] === 1 &&
    edges.every((v, i) => Number.isFinite(v) && (!i || v > edges[i - 1]))
  )
}

export function rowPosition(v: number, edges?: number[]) {
  if (!edges || v <= 0 || v >= 1) return v
  const at = v * (edges.length - 1),
    i = Math.floor(at)
  return edges[i] + (at - i) * (edges[i + 1] - edges[i])
}

export function rowFraction(v: number, edges?: number[]) {
  if (!edges || v <= 0 || v >= 1) return v
  let lo = 0,
    hi = edges.length - 1
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1
    if (edges[mid] <= v) lo = mid
    else hi = mid
  }
  return (lo + (v - edges[lo]) / (edges[hi] - edges[lo])) / (edges.length - 1)
}

// Rescale each side independently, preserving measured spacing and previous control points.
export function adjustEdge(edges: number[], index: number, target: number, anchors: number[]) {
  const n = edges.length - 1
  if (index <= 0 || index >= n || !Number.isFinite(target)) return edges
  const left = Math.max(0, ...anchors.filter((i) => i < index))
  const right = Math.min(n, ...anchors.filter((i) => i > index))
  const min = edges[left] + ((index - left) * 0.35) / n,
    max = edges[right] - ((right - index) * 0.35) / n
  if (min > max) return edges
  const delta = Math.min(max, Math.max(min, target)) - edges[index]
  return edges.map((v, i) => {
    if (i <= left || i >= right) return v
    const fixed = edges[i < index ? left : right]
    return v + (delta * (v - fixed)) / (edges[index] - fixed)
  })
}
