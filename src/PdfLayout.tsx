import { BookOpen, Check, File, PanelRight, Rows2 } from 'lucide-react'
import { useEffect, useRef, useState, type ReactNode, type RefObject } from 'react'
import { tr } from './i18n'
import type { Book, Box } from './model'
import { acquire } from './PdfDetail'
import { PageBrowser } from './PageBrowser'
import { renderPage, useCanvas, useReaderSource } from './render'
import './pdfLayout.css'

const modes = {
  single: ['한 쪽씩 보기', File],
  scroll: ['연속 스크롤', Rows2],
  spread: ['두 쪽 펼쳐보기', BookOpen],
  split: ['다른 쪽 함께 보기', PanelRight],
} as const
type Mode = keyof typeof modes
type Layout = { mode: Mode; cover: boolean; side?: number }
const initial: Layout = { mode: 'single', cover: false }

export function usePdfLayout(b: Book, temporarySingle: boolean) {
  const enabled = b.kind === 'pdf' && b.pages > 1
  const key = 'dangalpi.pdfLayout.' + b.id
  const [layout, set] = useState<Layout>(() => {
    if (enabled) {
      try {
        const saved = JSON.parse(localStorage.getItem(key) || 'null')
        if (saved && Object.hasOwn(modes, saved.mode)) {
          const side =
            Number.isInteger(saved.side) && saved.side >= 0 && saved.side < b.pages ? saved.side : undefined
          return {
            mode: saved.mode === 'split' && side === undefined ? 'single' : saved.mode,
            cover: saved.cover === true,
            side,
          }
        }
      } catch {
        /* Private browsing may restrict storage. */
      }
    }
    return initial
  })
  function change(value: Layout) {
    set(value)
    try {
      localStorage.setItem(key, JSON.stringify(value))
    } catch {
      /* Keep the layout for this session. */
    }
  }
  const mode = enabled && !temporarySingle ? layout.mode : 'single'
  const [choosing, setChoosing] = useState(false)
  const chooseSide = () => setChoosing(true)
  const setSide = (side: number) => change({ ...layout, mode: 'split', side })
  const closeSide = () => change({ ...layout, mode: 'single' })
  const side = mode === 'split' ? layout.side : undefined
  const sidePicker = choosing && enabled && !temporarySingle && (
    <PageBrowser
      book={b}
      referencePage={layout.side ?? b.page}
      go={setSide}
      close={() => setChoosing(false)}
    />
  )
  const spread = mode === 'spread'
  const continuous = mode === 'scroll'
  const offset = layout.cover && b.pages > 2 ? 1 : 0
  const first = spread ? Math.max(0, b.page - ((b.page + offset) % 2)) : b.page
  const last = spread && first >= offset ? Math.min(first + 1, b.pages - 1) : first
  const pages = continuous
    ? Array.from({ length: b.pages }, (_, n) => n)
    : first === last
      ? [first]
      : [first, last]
  const picker = (extras?: ReactNode) => (
    <LayoutPicker
      available={enabled && !temporarySingle}
      layout={layout}
      change={change}
      chooseSide={chooseSide}
      allowCover={b.pages > 2}
    >
      {extras}
    </LayoutPicker>
  )
  return {
    enabled,
    mode,
    spread,
    continuous,
    first,
    last,
    pages,
    picker,
    side,
    sidePicker,
    setSide,
    chooseSide,
    closeSide,
  }
}

function LayoutPicker({
  children,
  available,
  layout,
  change,
  chooseSide,
  allowCover,
}: {
  children?: ReactNode
  available: boolean
  layout: Layout
  change: (value: Layout) => void
  chooseSide: () => void
  allowCover: boolean
}) {
  const [open, show] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  const button = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (!open) return
    const outside = (e: Event) => {
      if (!box.current?.contains(e.target as Node)) show(false)
    }
    const escape = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      e.preventDefault()
      e.stopPropagation()
      show(false)
      button.current?.focus()
    }
    document.addEventListener('pointerdown', outside)
    document.addEventListener('focusin', outside)
    document.addEventListener('keydown', escape)
    return () => {
      document.removeEventListener('pointerdown', outside)
      document.removeEventListener('focusin', outside)
      document.removeEventListener('keydown', escape)
    }
  }, [open])
  const [name, Glyph] = modes[layout.mode]
  return (
    <div ref={box} className={available ? 'pdfLayout' : 'pdfLayout viewOnly'}>
      <button
        ref={button}
        className="ico"
        aria-label={tr('페이지 보기 방식')}
        aria-expanded={open}
        title={tr('페이지 보기 방식') + ' · ' + tr(name)}
        aria-description={tr(name)}
        data-mode={layout.mode}
        onClick={() => show(!open)}
      >
        <Glyph size={18} /> <span>{tr('보기')}</span>
      </button>
      {open && (
        <div className="layoutChoices" role="group" aria-label={tr('페이지 보기 방식')}>
          {available &&
            (Object.keys(modes) as Mode[]).map((mode) => {
              const [label, Symbol] = modes[mode]
              return (
                <button
                  key={mode}
                  aria-pressed={layout.mode === mode}
                  onClick={() => {
                    if (mode === 'split') chooseSide()
                    else change({ ...layout, mode })
                    show(false)
                    button.current?.focus()
                  }}
                >
                  <Symbol size={18} />
                  {tr(label)}
                  {layout.mode === mode && <Check size={16} />}
                </button>
              )
            })}
          {available && allowCover && (
            <label>
              <input
                type="checkbox"
                checked={layout.cover}
                onChange={(e) => {
                  change({ ...layout, mode: 'spread', cover: e.target.checked })
                }}
              />
              {tr('표지 따로 보기')}
            </label>
          )}
          {children && (
            <div
              className="viewExtras"
              onClick={(e) => {
                if ((e.target as Element).closest('button:not(.zoom button)')) show(false)
              }}
            >
              {children}
            </div>
          )}
        </div>
      )}
    </div>
  )
}

type Sheet = { canvas?: HTMLCanvasElement; sizeMarks?: Box[]; error?: string }

// Keep geometry after releasing off-screen canvases. A shared PDF worker serves
// the visible sheets, zoom detail and reference crops.
export function useReaderPages(
  b: Book,
  layout: ReturnType<typeof usePdfLayout>,
  view: RefObject<HTMLDivElement | null>,
) {
  const { enabled, continuous, first, last } = layout
  const ordinary = useCanvas(b, enabled ? -1 : b.page)
  const ratios = useRef(new Map<number, number>())
  const [sheets, setSheets] = useState(new Map<number, Sheet>())
  const [near, setNear] = useState<number[]>([])
  useEffect(() => {
    if (!continuous) return
    const visible = new Set<number>()
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          const index = Number((entry.target as HTMLElement).dataset.sheet)
          if (entry.isIntersecting) visible.add(index)
          else visible.delete(index)
        }
        setNear([...visible])
      },
      { root: view.current, rootMargin: '220px 0px' },
    )
    view.current!.querySelectorAll('[data-sheet]').forEach((node) => observer.observe(node))
    return () => {
      observer.disconnect()
      setNear([])
    }
  }, [continuous, b.pages, view])
  const source = useRef<ReturnType<typeof acquire> | null>(null)
  const jobs = useRef(new Map<number, AbortController>())
  const sizeKey = JSON.stringify(b.sizeChoice)
  useEffect(() => {
    if (!enabled) return
    const handle = acquire(b.id)
    source.current = handle
    return () => {
      source.current = null
      handle.release()
    }
  }, [enabled, b.id])
  useEffect(() => {
    if (!enabled) return
    const active = jobs.current
    return () => {
      active.forEach((controller) => controller.abort())
      active.clear()
    }
  }, [enabled, b.id, sizeKey])
  useEffect(() => {
    if (!enabled) return
    const wanted = new Set([b.page, first, last, ...(continuous ? near : [])])
    const active = jobs.current
    for (const [n, controller] of active) {
      if (!wanted.has(n)) {
        controller.abort()
        active.delete(n)
      }
    }
    setSheets((previous) => new Map([...previous].filter(([n]) => active.has(n))))
    for (const n of wanted) {
      if (active.has(n)) continue
      const controller = new AbortController()
      const { signal } = controller
      active.set(n, controller)
      const save = (sheet: Sheet) => {
        if (signal.aborted) return
        if (sheet.canvas) ratios.current.set(n, sheet.canvas.height / sheet.canvas.width)
        setSheets((previous) => new Map(previous).set(n, sheet))
      }
      void source
        .current!.doc.then(async (doc) => {
          if (signal.aborted) return
          const result = await renderPage(b, n, signal, false, doc, continuous ? 1450 : 2100)
          if (result) save(result)
        })
        .catch(() => save({ error: tr('이 쪽을 표시할 수 없어요. 원본 파일을 확인하세요.') }))
    }
  }, [enabled, b.id, sizeKey, b.page, first, last, continuous, near])
  function sheet(n: number): Sheet {
    return enabled ? (sheets.get(n) ?? {}) : ordinary
  }
  function ratio(n: number) {
    const canvas = sheet(n).canvas
    return canvas ? canvas.height / canvas.width : (ratios.current.get(n) ?? Math.SQRT2)
  }
  const active = sheet(b.page)
  // Even when both panes display the same page, each needs its own DOM canvas.
  const sideSheet = useCanvas(b, layout.side ?? -1, 'surface', source)
  useReaderSource(b, active.canvas)
  return { ...active, sheet, ratio, sheets, sideSheet }
}
