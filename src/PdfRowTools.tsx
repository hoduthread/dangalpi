import { useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { tr } from './i18n'
import { canJoin } from './groupBands'
import { band, type Point, type Region } from './model'
import { repeatPlan, type RepeatBlock } from './repeats'

type Props = {
  children: ReactNode
  r: Region
  preview?: RepeatBlock
  lines: Point[]
  numbers: number[]
  focus: number
  toggle: (index: number) => void
}

// The page can pan and zoom independently. Keep the hit targets at screen size,
// and project each printed gap onto the reader rather than scaling the buttons.
export function PdfRowTools({ children, r, lines, numbers, focus, toggle, preview }: Props) {
  const slot = useRef<HTMLDivElement>(null)
  const tools = useRef<HTMLDivElement>(null)
  const guides = useRef<HTMLDivElement>(null)
  const [desk, setDesk] = useState<HTMLElement | null>(null)
  const [dense, setDense] = useState(true)
  const [, y, , height] = r.rect
  const gaps = lines.slice(1).map(([top], i) => ((top + lines[i][1]) / 2 - y) / height)
  const active = Math.min(focus, gaps.length - 1)
  const spacing = gaps.reduce((min, gap, i) => (i ? Math.min(min, gap - gaps[i - 1]) : min), 1)
  const page = r.page
  const end = r.rect[0] + r.rect[2]
  const grouped = gaps.length > 0
  // Linked instructions can point to the same line or run out of page order.
  const marks = r.links ? [] : preview ? [{ ...preview, depth: 0 }] : repeatPlan(r).nodes
  useLayoutEffect(() => {
    const main = slot.current?.closest('main')
    setDesk(main?.querySelector<HTMLElement>('.workspace > .desk') ?? null)
  }, [])
  useLayoutEffect(() => {
    const bar = tools.current
    const layer = guides.current
    const view = desk?.querySelector<HTMLElement>('.paperScroll')
    if (!bar || !view || !desk || !layer) return
    let section: HTMLElement | null = null
    const touch = matchMedia('(pointer: coarse)')
    function place() {
      if (!desk || !bar || !view || !layer) return
      const target = view.querySelector<HTMLElement>('[data-sheet="' + page + '"] .editingBand')
      if (target !== section) {
        if (section) observer.unobserve(section)
        section = target
        if (section) observer.observe(section)
      }
      const bounds = desk.getBoundingClientRect()
      const area = section?.getBoundingClientRect()
      const limit = bounds.height - bar.offsetHeight - 12
      const dock = bounds.width < 540 || !area || area.height + 60 > limit
      bar.dataset.dock = String(dock)
      if (!area || dock) bar.style.removeProperty('top')
      else {
        const below = area.bottom - bounds.top + 14
        const above = area.top - bounds.top - bar.offsetHeight - 14
        bar.style.top = Math.max(8, Math.min(limit, below <= limit ? below : above)) + 'px'
      }
      layer.hidden = !area
      if (!area) return
      const pageWidth = section!.parentElement!.getBoundingClientRect().width
      // Use the existing margin first. When zoomed in, keep a separate touch target.
      const room = pageWidth <= view.clientWidth + 1 ? (1 - end) * Math.min(bounds.width, 790) : 0
      const reserve = grouped ? Math.max(0, Math.ceil(58 - room)) : 0
      view.style.setProperty('--line-rail', reserve + 'px')
      const compact = bounds.width < 540 || touch.matches || spacing * area.height < 23
      setDense(compact)
      layer.style.height = view.clientHeight + 'px'
      const right = Math.min(bounds.width - 60, area.right - bounds.left + 4)
      const left = Math.max(0, area.left - bounds.left)
      layer.style.setProperty('--gap-top', area.top - bounds.top + 'px')
      layer.style.setProperty('--gap-height', area.height + 'px')
      layer.style.setProperty('--gap-left', left + 'px')
      layer.style.setProperty('--mark-left', Math.max(2, left - 10) + 'px')
      layer.style.setProperty('--gap-width', Math.max(0, right - left) + 'px')
    }
    const observer = new ResizeObserver(place)
    observer.observe(desk)
    observer.observe(view)
    observer.observe(bar)
    // Reopening a saved section can mount the PDF canvas after the editor.
    const sheets = new MutationObserver(place)
    sheets.observe(view, { childList: true, subtree: true })
    view.addEventListener('scroll', place)
    place()
    return () => {
      sheets.disconnect()
      observer.disconnect()
      view.style.removeProperty('--line-rail')
      view.removeEventListener('scroll', place)
    }
  }, [desk, page, spacing, end, grouped])
  const bar = (
    <div className="pdfRowTools" ref={tools} role="group" aria-label={tr('도안에서 편집')}>
      {children}
    </div>
  )
  return (
    <div ref={slot} className="pdfRowSlot">
      {desk
        ? createPortal(
            <>
              <div className="pdfGuides" data-dense={dense} ref={guides}>
                <div className="pdfGaps">
                  {gaps.map((gap, i) => {
                    if (dense && i !== active) return null
                    const joined = numbers[i] === numbers[i + 1]
                    const locked = !joined && !canJoin(r, numbers[i])
                    const label = locked
                      ? tr('부분 반복 경계')
                      : joined
                        ? tr('{0}번째 줄 뒤에서 나누기', i + 1)
                        : tr('{0}번째 줄과 다음 줄 합치기', i + 1)
                    return (
                      <div
                        key={i}
                        className="pdfGap"
                        style={{ top: gap * 100 + '%' }}
                        data-joined={joined}
                        data-active={i === active}
                      >
                        <button
                          type="button"
                          disabled={locked}
                          aria-label={label}
                          title={label}
                          onClick={() => toggle(i)}
                        >
                          <span>
                            {locked ? tr('부분 반복 경계') : joined ? tr('나누기') : tr('합치기')}
                          </span>
                        </button>
                      </div>
                    )
                  })}
                </div>
                <div className="pdfBrackets" aria-hidden>
                  {marks.map((b) => {
                    const top = band(r, b.from - 1)[1]
                    const [, bottom, , h] = band(r, b.to - 1)
                    return (
                      <div
                        key={b.from + '-' + b.to}
                        className="pdfBracket"
                        data-preview={!!preview}
                        style={{
                          top: ((top - y) / height) * 100 + '%',
                          height: ((bottom + h - top) / height) * 100 + '%',
                          left: -Math.min(b.depth, 4) * 7,
                        }}
                      >
                        <b>×{b.times}</b>
                      </div>
                    )
                  })}
                </div>
              </div>
              {bar}
            </>,
            desk,
          )
        : bar}
    </div>
  )
}
