import { useEffect, useRef, useState } from 'react'
import { RotateCw, Undo2, WandSparkles } from 'lucide-react'
import { tr } from './i18n'
import type { Book } from './model'
import { CornerHandles } from './CornerHandles'
import { unpackPages } from './photoPages'
import {
  applyScan,
  drawSource,
  needsCopy,
  originalScan,
  rotateScan,
  validCorners,
  type Scan,
} from './photoScan'
import { fileFor } from './storage'
import { enhance } from './render'
import { Modal } from './ui'
import './photoScan.css'

type View = 'corners' | 'result' | 'original'
const recommended = { light: 85, sharp: 32 }
const tabs = { corners: '모서리 맞춤', result: '보정 결과', original: '원본 보기' } as const
export function PhotoScanDialog({
  book,
  close,
  busy,
  save,
}: {
  book: Book
  close: () => void
  busy: boolean
  save: (scan: Scan) => void
}) {
  const { id, page, pages } = book
  const initial = book.scans?.[page]
  const [scan, set] = useState<Scan>(() => initial ?? { ...originalScan(), ...recommended })
  const [view, show] = useState<View>(initial ? 'result' : 'corners')
  const canvas = useRef<HTMLCanvasElement>(null)
  const [source, load] = useState<HTMLImageElement>()
  const [error, fail] = useState(false)
  const copy = needsCopy(book, scan)
  const turn = view === 'original' ? 0 : scan.turn
  const effects = view === 'result' ? scan : null
  useEffect(() => {
    let stopped = false,
      url = ''
    async function read() {
      const file = await fileFor(id)
      if (!file) throw Error()
      const blob = pages === 1 ? file : (await unpackPages(file))[page]
      if (stopped) return
      const image = new Image()
      image.src = url = URL.createObjectURL(blob)
      await image.decode()
      if (!stopped) load(image)
    }
    read().catch(() => {
      if (!stopped) fail(true)
    })
    return () => {
      stopped = true
      if (url) URL.revokeObjectURL(url)
    }
  }, [id, page, pages])
  useEffect(() => {
    if (!source) return
    const frame = requestAnimationFrame(() => {
      try {
        const c = canvas.current!
        drawSource(c, source, turn, 1400)
        if (effects)
          void applyScan(c, effects)
            .then(() => {
              if (book.contrast) enhance(c)
            })
            .catch(() => fail(true))
      } catch {
        fail(true)
      }
    })
    return () => cancelAnimationFrame(frame)
  }, [source, turn, effects, view, book.contrast])
  function adjust(values: Partial<Scan>) {
    set({ ...scan, ...values })
    show('result')
  }
  return (
    <Modal
      title={tr('사진 스캔 보정')}
      close={() => {
        if (!busy) close()
      }}
      wide
    >
      <div className="scanEditor">
        <div className="scanViews">
          {(Object.keys(tabs) as View[]).map((t) => (
            <button key={t} aria-pressed={view === t} onClick={() => show(t)}>
              {tr(tabs[t])}
            </button>
          ))}
        </div>
        <div className="scanStage">
          {error ? (
            <small role="alert">{tr('사진을 열 수 없어요.')}</small>
          ) : !source ? (
            <small>{tr('불러오는 중…')}</small>
          ) : (
            <div className="scanSheet">
              <canvas ref={canvas} width="1" height="1" />
              {view === 'corners' && (
                <>
                  <svg viewBox="0 0 1 1" preserveAspectRatio="none" aria-hidden="true">
                    <path
                      fillRule="evenodd"
                      d={'M0 0H1V1H0Z M' + scan.corners.join(' L') + 'Z'}
                      fill="#15181780"
                    />
                    <polygon
                      points={scan.corners.join(' ')}
                      fill="none"
                      vectorEffect="non-scaling-stroke"
                      stroke="var(--accent)"
                      strokeWidth="2"
                    />
                  </svg>
                  <CornerHandles
                    canvas={canvas}
                    corners={scan.corners}
                    valid={validCorners}
                    update={(corners) => set({ ...scan, corners })}
                  />
                </>
              )}
            </div>
          )}
        </div>
        <small>
          {view === 'corners'
            ? tr('점을 종이 네 귀퉁이에 맞춘 뒤 보정 결과를 확인하세요.')
            : view === 'original'
              ? tr('보정 전 사진이에요. 설정은 그대로 유지돼요.')
              : tr('이 쪽에만 적용돼요. 원본은 그대로 보관해요.')}
        </small>
        {book.contrast && view === 'result' && (
          <small>{tr('햇빛 버튼의 흑백 대비 보정이 켜져 있어요.')}</small>
        )}
        <div className="scanActions">
          <button
            className="soft"
            onClick={() => {
              set(rotateScan)
              show('corners')
            }}
          >
            <RotateCw size={16} />
            {tr('90° 회전')}
          </button>
          <button className="soft" onClick={() => adjust(recommended)}>
            <WandSparkles size={16} />
            {tr('추천 보정')}
          </button>
          <button className="soft" onClick={() => adjust(originalScan())}>
            <Undo2 size={16} />
            {tr('원본으로')}
          </button>
        </div>
        {(['light', 'sharp'] as const).map((k) => {
          const name = tr(k === 'light' ? '그림자 완화' : '글자 선명도')
          return (
            <label className="scanRange" key={k}>
              {name}
              <input
                type="range"
                aria-label={name}
                min="0"
                max="100"
                value={scan[k]}
                onChange={(e) => adjust({ [k]: Number(e.target.value) })}
              />
              <output>{scan[k]}</output>
            </label>
          )
        })}
        {copy && view === 'result' && (
          <small className="scanWarning" role="status">
            {tr(
              '이 쪽에 표시가 있어요. 기존 도안과 기록은 남기고, 필기와 진행 기록이 없는 새 도안으로 열어요.',
            )}
          </small>
        )}
        <footer>
          <button disabled={busy} onClick={close}>
            {tr('취소')}
          </button>
          <button
            className="primary"
            disabled={busy || !source || error}
            onClick={() => (view !== 'result' ? show('result') : save(scan))}
          >
            {tr(view !== 'result' ? '보정 미리보기' : copy ? '새 도안으로 열기' : '적용')}
          </button>
        </footer>
      </div>
    </Modal>
  )
}
