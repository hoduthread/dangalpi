import { useLayoutEffect, useRef, useState, type MouseEvent, type PointerEvent } from 'react'
import { createPortal } from 'react-dom'
import { tr } from './i18n'
import { clamp } from './model'
import type { PdfLink, PdfTarget } from './pdfLinks'

// Capture on the link so the browser delivers its native click. The paper
// still receives the bubbling pan/pinch events and decides whether it was a tap.
export function usePdfLinkGesture() {
  const tap = useRef<Element | null>(null)
  function capture(e: PointerEvent) {
    tap.current = null
    const link = (e.target as Element).closest('.pdfLink')
    const node = link ?? e.currentTarget
    node.setPointerCapture(e.pointerId)
  }
  function finish(e: PointerEvent, tapped: boolean) {
    const link = (e.target as Element).closest('.pdfLink')
    if (link && tapped && e.button === 0) tap.current = link
    return !!link
  }
  function guard(e: MouseEvent) {
    const link = (e.target as Element).closest('.pdfLink')
    if (link && e.detail && tap.current !== link) {
      e.preventDefault()
      e.stopPropagation()
    }
    tap.current = null
  }
  return { capture, finish, guard }
}

function LinkTip({ anchor, label }: { anchor: HTMLElement; label: string }) {
  const ref = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const tip = ref.current!
    function place() {
      const r = anchor.getBoundingClientRect()
      const x = clamp(r.left + (r.width - tip.offsetWidth) / 2, 8, innerWidth - tip.offsetWidth - 8)
      const above = r.top - tip.offsetHeight - 7
      tip.style.left = x + 'px'
      tip.style.top = clamp(above >= 8 ? above : r.bottom + 7, 8, innerHeight - tip.offsetHeight - 8) + 'px'
    }
    place()
    window.addEventListener('scroll', place, true)
    window.addEventListener('resize', place)
    return () => {
      window.removeEventListener('scroll', place, true)
      window.removeEventListener('resize', place)
    }
  }, [anchor, label])
  return createPortal(
    <div className="pdfLinkTip" ref={ref} role="tooltip">
      {label}
    </div>,
    document.body,
  )
}

export function PdfLinks({ links, go }: { links: PdfLink[]; go: (target: PdfTarget) => void }) {
  const [tip, show] = useState<{ anchor: HTMLElement; label: string }>()
  const hide = () => show(undefined)
  return (
    <>
      {links.map((link, i) => {
        const [x, y, w, h] = link.rect
        const label =
          'href' in link
            ? tr('{0}으로 이동합니다', link.label)
            : tr('{0}쪽으로 이동합니다', link.target.page + 1)
        return (
          <a
            key={i}
            className="pdfLink"
            style={{ left: x * 100 + '%', top: y * 100 + '%', width: w * 100 + '%', height: h * 100 + '%' }}
            aria-label={label}
            draggable={false}
            {...('href' in link
              ? { href: link.href, target: '_blank', rel: 'noopener noreferrer' }
              : { role: 'link', tabIndex: 0 })}
            onPointerEnter={(e) => {
              if (e.pointerType === 'mouse' && !e.buttons) show({ anchor: e.currentTarget, label })
            }}
            onPointerLeave={hide}
            onPointerDown={hide}
            onFocus={(e) => {
              if (e.currentTarget.matches(':focus-visible')) show({ anchor: e.currentTarget, label })
            }}
            onBlur={hide}
            onKeyDown={(e) => {
              if (e.key === 'Escape') hide()
              if (e.key === 'Enter' && 'target' in link) {
                e.preventDefault()
                e.currentTarget.click()
              }
            }}
            onClick={(e) => {
              hide()
              e.stopPropagation()
              if ('target' in link) go(link.target)
            }}
          />
        )
      })}
      {tip && <LinkTip {...tip} />}
    </>
  )
}
