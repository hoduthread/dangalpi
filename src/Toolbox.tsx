import { useEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { topics } from './helpTopics'
import { tr } from './i18n'

const entries = topics.flatMap((topic) => topic.entries)
export function Toolbox({ children, inert }: { children: ReactNode; inert: boolean }) {
  const host = useRef<HTMLDivElement>(null)
  const [labels, show] = useState(false)
  const [tip, setTip] = useState<{ label: string; detail?: string; x: number; y: number }>()
  const holding = useRef<{ x: number; y: number; timer: number } | undefined>(undefined)
  const skipClick = useRef(false)
  function stop() {
    clearTimeout(holding.current?.timer)
    holding.current = undefined
  }
  useEffect(() => stop, [])
  useEffect(() => {
    if (!labels && !tip) return
    function close() {
      show(false)
      setTip(undefined)
    }
    function outside(e: Event) {
      if (!host.current?.contains(e.target as Node)) close()
    }
    function escape(e: KeyboardEvent) {
      if (e.key === 'Escape') close()
    }
    const timer = labels ? window.setTimeout(close, 6500) : undefined
    document.addEventListener('pointerdown', outside, true)
    document.addEventListener('keydown', escape)
    window.addEventListener('resize', close)
    return () => {
      clearTimeout(timer)
      document.removeEventListener('pointerdown', outside, true)
      document.removeEventListener('keydown', escape)
      window.removeEventListener('resize', close)
    }
  }, [labels, tip])
  function describe(el: EventTarget) {
    const btn = (el as Element).closest('button')
    const label = btn?.getAttribute('aria-label')
    if (!btn || !label || labels || holding.current) return
    const entry = entries.find((v) => tr(v.name) === label)
    const detail = entry ? tr(entry.details[0]).split(/(?<=[.!?])\s|(?<=。)/u)[0] : undefined
    const r = btn.getBoundingClientRect()
    const horizontal = getComputedStyle(host.current!).flexDirection === 'row'
    setTip({
      label,
      detail,
      x: Math.max(8, Math.min(innerWidth - 244, horizontal ? r.x - 90 : r.right + 10)),
      y: Math.max(8, Math.min(innerHeight - 126, horizontal ? r.y - 118 : r.y)),
    })
  }
  return (
    <>
      <div
        className="toolbox"
        ref={host}
        inert={inert}
        data-labels={labels || undefined}
        onPointerDownCapture={(e) => {
          stop()
          setTip(undefined)
          skipClick.current = false
          if (e.pointerType === 'mouse' || !e.isPrimary || labels) return
          holding.current = {
            x: e.clientX,
            y: e.clientY,
            timer: window.setTimeout(() => {
              skipClick.current = true
              show(true)
            }, 480),
          }
        }}
        onPointerMove={(e) => {
          const h = holding.current
          if (h && Math.hypot(e.clientX - h.x, e.clientY - h.y) > 9) stop()
        }}
        onPointerUpCapture={stop}
        onPointerCancel={stop}
        onContextMenu={(e) => {
          if (holding.current || labels) e.preventDefault()
        }}
        onClickCapture={(e) => {
          setTip(undefined)
          if (skipClick.current && e.detail) {
            skipClick.current = false
            e.stopPropagation()
            e.preventDefault()
            return
          }
          show(false)
        }}
        onPointerOver={(e) => {
          if (e.pointerType === 'mouse') describe(e.target)
        }}
        onPointerLeave={() => setTip(undefined)}
        onFocus={(e) => {
          if (e.target.matches(':focus-visible')) describe(e.target)
        }}
        onBlur={() => setTip(undefined)}
        onScroll={() => setTip(undefined)}
      >
        {children}
      </div>
      {tip &&
        !labels &&
        createPortal(
          <div role="tooltip" className="toolDescription" style={{ left: tip.x, top: tip.y }}>
            <strong>{tip.label}</strong>
            {tip.detail && <span>{tip.detail}</span>}
          </div>,
          document.body,
        )}
    </>
  )
}
