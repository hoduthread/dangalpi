import { scanGrids, type PinnedGrid } from './scanGrids'
import type { Point } from './model'

self.onmessage = ({
  data,
}: MessageEvent<{
  bitmap: ImageBitmap
  points: Point[]
  rising: boolean
  photo: boolean
  pinned?: PinnedGrid
}>) => {
  const { bitmap, points, rising, photo } = data
  const canvas = new OffscreenCanvas(bitmap.width, bitmap.height)
  canvas.getContext('2d', { willReadFrequently: true })!.drawImage(bitmap, 0, 0)
  bitmap.close()
  self.postMessage(scanGrids(canvas, points, rising, photo, data.pinned))
}
