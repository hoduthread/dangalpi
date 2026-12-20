import { useState, useEffect } from 'react'
import { Check, Copy, Download } from 'lucide-react'
import { tr } from './i18n'
export type CardFile = { url: string; file: File }
export const cardCredit = 'Design © dangalpi.com'
export const palettes = [
  {
    name: '솔잎',
    paper: '#fcf7e9',
    ink: '#203f37',
    accent: '#b74425',
    fill: '#376858',
    tint: '#e4ebdb',
    stitch: '#538373',
  },
  {
    name: '산딸기',
    paper: '#fff2ed',
    ink: '#55303b',
    accent: '#b33d49',
    fill: '#94455d',
    tint: '#f4ddd9',
    stitch: '#be7185',
  },
  {
    name: '바다',
    paper: '#eff6fc',
    ink: '#183f59',
    accent: '#295ab5',
    fill: '#346686',
    tint: '#d9e6f3',
    stitch: '#598bac',
  },
]

// A knitted colorwork swatch for days without a photo.
export function swatch(
  ctx: CanvasRenderingContext2D,
  [base, motifInk, band, stitch, dot] = ['#274c43', '#faedce', '#e6855e', '#427464', '#f4c461'],
) {
  const motif = [
    '...#...#...',
    '...##.##...',
    '....###....',
    '##...#...##',
    '.##.#.#.##.',
    '..##...##..',
    '.##.#.#.##.',
    '##...#...##',
    '....###....',
    '...##.##...',
    '...#...#...',
  ]
  ctx.fillStyle = base
  ctx.fillRect(72, 310, 936, 690)
  ctx.lineCap = 'round'
  ctx.lineWidth = 8
  for (let row = 0; row < 35; row++) {
    for (let col = 0; col < 47; col++) {
      const x = 80 + col * 20,
        y = 315 + row * 20
      const m = Math.abs(row - 17)
      const center = motif[row - 12]?.[(col + 3) % 15] === '#'
      const stripe = m === 9 || m === 15 || (m === 7 && col % 2 === 1) || (m === 12 && col % 4 === 3)
      const diamond = Math.abs(((col + 1) % 8) - 4) + Math.abs(m - 12) === 2
      ctx.strokeStyle =
        center || diamond ? motifInk : stripe ? band : m === 0 && col % 15 === 8 ? dot : stitch
      ctx.beginPath()
      ctx.moveTo(x - 6, y)
      ctx.lineTo(x, y + 12)
      ctx.lineTo(x + 6, y)
      ctx.stroke()
    }
  }
}

export function SaveImage({ ready, onDownload }: { ready?: CardFile | false; onDownload?: () => void }) {
  return (
    <button
      disabled={!ready}
      className="primary"
      onClick={() => {
        if (!ready) return
        const a = document.createElement('a')
        a.href = ready.url
        a.download = ready.file.name
        a.click()
        onDownload?.()
      }}
    >
      <Download />
      {tr('이미지 저장')}
    </button>
  )
}

export function ExportActions({
  ready,
  track,
}: {
  ready?: CardFile
  track?: (key: 'copy' | 'download') => void
}) {
  const [state, setState] = useState<'idle' | 'copying' | 'copied' | 'failed'>('idle')
  useEffect(() => {
    if (state !== 'copied') return
    const timer = window.setTimeout(() => setState('idle'), 2200)
    return () => window.clearTimeout(timer)
  }, [state])

  async function copy() {
    if (!ready || state === 'copying') return
    setState('copying')
    try {
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': ready.file })])
      track?.('copy')
      setState('copied')
    } catch {
      setState('failed')
    }
  }
  return (
    <>
      <div className="cardButtons">
        <SaveImage ready={ready} onDownload={() => track?.('download')} />
        <button className="soft" disabled={!ready || state === 'copying'} onClick={copy}>
          {state === 'copied' ? <Check /> : <Copy />}
          <span aria-live="polite">{state === 'copied' ? tr('복사 완료') : tr('복사하기')}</span>
        </button>
      </div>
      {state === 'failed' && (
        <small role="alert" className="danger">
          {tr('이미지를 복사할 수 없어요. 이미지 저장을 이용해 주세요.')}
        </small>
      )}
    </>
  )
}
