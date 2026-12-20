import { useState, useRef, type PointerEvent } from 'react'
import { Check, Undo2, Redo2, Eraser, Pipette, Plus } from 'lucide-react'
import { tr } from './i18n'
import {
  initialSwatch,
  motifs,
  patterns,
  size,
  stitchLine,
  strandColors,
  type Swatch,
} from './profileSwatch'
import './swatchEditor.css'

export function useSwatch() {
  const [history, set] = useState({ past: [] as Swatch[], present: initialSwatch, future: [] as Swatch[] })
  const [brush, select] = useState(1)
  const { past, present, future } = history
  return {
    present,
    brush,
    select,
    draw: (next: Swatch, continuing = false) =>
      set((h) => ({
        past: continuing ? h.past : [...h.past.slice(-49), h.present],
        present: next,
        future: [],
      })),
    undo: past.length
      ? () => set({ past: past.slice(0, -1), present: past.at(-1)!, future: [present, ...future] })
      : undefined,
    redo: future.length
      ? () => set({ past: [...past, present], present: future[0], future: future.slice(1) })
      : undefined,
    reset: () => {
      select(1)
      set({ past: [], present: initialSwatch, future: [] })
    },
  }
}

function stitches(cells: number[], threads: string[]) {
  return threads.map((color, index) => {
    if (index === 0) return null
    const d = cells
      .map((v, i) => (v === index ? 'M' + (i % size) + ' ' + Math.floor(i / size) + 'h1v1h-1z' : ''))
      .join('')
    return <path key={index} d={d} fill={color} />
  })
}

export function SwatchEditor({
  model,
  base,
  hasPhoto,
  usingPhoto,
  togglePhoto,
}: {
  model: ReturnType<typeof useSwatch>
  base: string
  hasPhoto: boolean
  usingPhoto: boolean
  togglePhoto: (on: boolean) => void
}) {
  const { present, draw, undo, redo, brush, select } = model
  const { cells } = present
  const threads = strandColors(present, base)
  const stroke = useRef<{ id: number; last: number; yarn: number; work: Swatch } | null>(null)
  const colorStart = useRef(false)
  const [cursor, move] = useState(Math.floor((size * size) / 2))
  const preset = patterns.findIndex((p) => p.every((v, i) => cells[i] === v))
  function at(e: PointerEvent<HTMLDivElement>) {
    const b = e.currentTarget.getBoundingClientRect()
    const x = Math.floor(((e.clientX - b.left) / b.width) * size)
    const y = Math.floor(((e.clientY - b.top) / b.height) * size)
    return x < 0 || y < 0 || x >= size || y >= size ? -1 : x + y * size
  }
  function paint(index: number) {
    const yarn = cells[index] === brush ? 0 : brush
    const work = { ...present, cells: cells.slice() }
    work.cells[index] = yarn
    draw(work)
    move(index)
    return { work, yarn }
  }
  function start(e: PointerEvent<HTMLDivElement>) {
    const index = at(e)
    if (!e.isPrimary || e.button !== 0 || index < 0 || stroke.current) return
    e.currentTarget.setPointerCapture(e.pointerId)
    stroke.current = { id: e.pointerId, last: index, ...paint(index) }
  }
  function drag(e: PointerEvent<HTMLDivElement>) {
    const current = stroke.current
    if (!current || current.id !== e.pointerId) return
    const index = at(e)
    if (index === current.last) return
    if (index >= 0) {
      const next = current.work.cells.slice()
      stitchLine(next, current.last < 0 ? index : current.last, index, current.yarn)
      current.work = { ...current.work, cells: next }
      draw(current.work, true)
      move(index)
    }
    current.last = index
  }
  function end(e: PointerEvent<HTMLDivElement>) {
    if (e.pointerId === stroke.current?.id) stroke.current = null
  }
  const colorName = (i: number) => (i ? tr('배색실 {0}', i) : tr('바탕실'))
  return (
    <div className="sw-editor">
      {hasPhoto && (
        <div className="pc-chips">
          <button aria-pressed={!usingPhoto} onClick={() => togglePhoto(false)}>
            {tr('편물')}
          </button>
          <button aria-pressed={usingPhoto} onClick={() => togglePhoto(true)}>
            {tr('작품 사진')}
          </button>
        </div>
      )}
      {usingPhoto ? (
        <p>{tr('편물을 선택하면 사진을 유지한 채 무늬를 편집할 수 있어요.')}</p>
      ) : (
        <>
          <div className="sw-presets" role="group" aria-label={tr('무늬 선택')}>
            {patterns.map((p, i) => (
              <button
                key={i}
                aria-pressed={preset === i}
                onClick={() => {
                  if (i !== preset) draw({ ...present, cells: p })
                }}
              >
                {i === patterns.length - 1 ? (
                  <span>
                    <Plus />
                  </span>
                ) : (
                  <svg viewBox="-1 -1 19 19" aria-hidden="true" style={{ background: threads[0] }}>
                    {stitches(p, threads)}
                  </svg>
                )}
                {tr(motifs[i])}
              </button>
            ))}
          </div>
          <div className="sw-paints" role="group" aria-label={tr('실 색상')}>
            {threads.map((color, i) => (
              <button
                key={i}
                aria-label={colorName(i)}
                title={colorName(i)}
                aria-pressed={brush === i}
                style={{ backgroundColor: color }}
                onClick={() => select(i)}
              >
                {brush === i ? <Check /> : i === 0 ? <Eraser /> : null}
              </button>
            ))}
            <label title={tr('선택한 실 색상 변경')}>
              <Pipette />
              <span>{tr('실 색상 변경')}</span>
              <input
                type="color"
                value={threads[brush]}
                aria-label={tr('선택한 실 색상 변경')}
                onClick={() => {
                  colorStart.current = false
                }}
                onBlur={() => {
                  colorStart.current = false
                }}
                onChange={(e) => {
                  draw(
                    { ...present, colors: { ...present.colors, [brush]: e.currentTarget.value } },
                    colorStart.current,
                  )
                  colorStart.current = true
                }}
              />
            </label>
          </div>
          <div className="sw-tools">
            <b>{tr('17코 × 17단')}</b>
            <button
              disabled={!undo}
              aria-label={tr('무늬 되돌리기')}
              title={tr('무늬 되돌리기')}
              onClick={undo}
            >
              <Undo2 />
            </button>
            <button
              disabled={!redo}
              aria-label={tr('무늬 다시 실행')}
              title={tr('무늬 다시 실행')}
              onClick={redo}
            >
              <Redo2 />
            </button>
          </div>
          <div
            className="sw-grid"
            role="application"
            aria-label={tr('배색 그리기')}
            aria-describedby="sw-help"
            tabIndex={0}
            onPointerDown={start}
            onPointerMove={drag}
            onLostPointerCapture={end}
            onPointerUp={end}
            onPointerCancel={end}
            onKeyDown={(e) => {
              const x = cursor % size
              if (e.key === 'ArrowLeft') move(cursor - (x ? 1 : 0))
              else if (e.key === 'ArrowRight') move(cursor + (x === size - 1 ? 0 : 1))
              else if (e.key === 'ArrowUp') move(cursor >= size ? cursor - size : cursor)
              else if (e.key === 'ArrowDown') move(cursor + size < cells.length ? cursor + size : cursor)
              else if (e.key === ' ' || e.key === 'Enter') {
                if (!e.repeat) paint(cursor)
              } else return
              e.preventDefault()
            }}
          >
            <svg
              viewBox="0 0 17 17"
              preserveAspectRatio="none"
              aria-hidden="true"
              style={{ background: threads[0] }}
            >
              <defs>
                <pattern id="sw-stitch" width="1" height="1" patternUnits="userSpaceOnUse">
                  <path d="M0 1V0H1" stroke="#20180e" strokeOpacity=".31" fill="none" strokeWidth=".068" />
                  <path
                    d="M.18 .17Q.23 .62 .5 .84 Q.77 .62 .82 .17"
                    fill="none"
                    stroke="#291b0c"
                    strokeWidth=".105"
                    strokeOpacity=".14"
                    strokeLinecap="round"
                  />
                </pattern>
              </defs>
              {stitches(cells, threads)}
              <rect width={size} height={size} fill="url(#sw-stitch)" />
              <rect
                className="sw-cursor"
                x={cursor % size}
                y={Math.floor(cursor / size)}
                width="1"
                height="1"
                stroke="white"
                fill="none"
                strokeWidth=".13"
              />
            </svg>
            <span className="sw-position" aria-live="polite">
              {tr('{0}단 · {1}코', size - Math.floor(cursor / size), size - (cursor % size))} ·{' '}
              {colorName(cells[cursor])}
            </span>
          </div>
          <small id="sw-help">
            {tr('실을 골라 한 칸씩 누르거나 쭉 그어 보세요. 같은 색을 다시 누르면 지워져요.')}
          </small>
        </>
      )}
    </div>
  )
}
