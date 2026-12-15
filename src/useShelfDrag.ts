import { tr } from './i18n.ts'
import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'
import type { Book } from './model'

type Drag = { ids: string[]; label: string }

export function useShelfDrag(drop: (ids: string[], folder: string) => void) {
  const [drag, setDrag] = useState<Drag>()
  const chip = useRef<HTMLDivElement>(null)
  const cancel = useRef<(() => void) | null>(null)
  const skipClick = useRef(false)
  useEffect(() => () => cancel.current?.(), [])

  function start(e: ReactPointerEvent<HTMLButtonElement>, book: Book, selected: string[] | null) {
    if (!e.isPrimary || e.button !== 0 || cancel.current) return
    const card = e.currentTarget
    const shelf = card.closest('.shelf')!
    const rail = shelf.querySelector<HTMLElement>('.shelfFolders')!
    const ids = selected?.includes(book.id) ? selected : [book.id]
    const touch = e.pointerType === 'touch'
    const pointer = e.pointerId
    const controller = new AbortController()
    const { signal } = controller
    const fromX = e.clientX,
      fromY = e.clientY
    let x = fromX,
      y = fromY,
      moving = false,
      frame = 0,
      hold = 0
    let target: HTMLElement | null = null

    function underPointer() {
      const el = document.elementFromPoint(x, y)?.closest<HTMLElement>('[data-drop-folder]')
      return el && rail.contains(el) ? el : null
    }
    function paint() {
      const next = underPointer()
      if (next !== target) {
        target?.removeAttribute('data-over')
        target = next
        target?.setAttribute('data-over', '')
      }
      const badge = chip.current
      if (badge) {
        const left = Math.max(6, Math.min(x - 24, window.innerWidth - badge.offsetWidth - 6))
        badge.style.transform = 'translate(' + left + 'px,' + (y < 64 ? y + 24 : y - 56) + 'px)'
      }
      // Let a held card reach destinations past the end of a long folder list.
      const rect = rail.getBoundingClientRect()
      if (x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom) {
        const dir = y < rect.top + 22 ? -1 : y > rect.bottom - 22 ? 1 : 0
        if (dir) rail.scrollTop += dir * 5
      }
      frame = requestAnimationFrame(paint)
    }
    function begin() {
      moving = true
      skipClick.current = true
      setDrag({ ids, label: ids.length > 1 ? ids.length + tr('개 도안') : book.title })
      frame = requestAnimationFrame(paint)
    }
    function stop() {
      controller.abort()
      window.clearTimeout(hold)
      cancelAnimationFrame(frame)
      target?.removeAttribute('data-over')
      cancel.current = null
      if (moving) setDrag(undefined)
    }
    cancel.current = stop
    card.setPointerCapture(pointer)
    if (touch) hold = window.setTimeout(begin, 360)
    window.addEventListener(
      'pointermove',
      (event) => {
        if (event.pointerId !== pointer) return
        x = event.clientX
        y = event.clientY
        if (moving || Math.hypot(x - fromX, y - fromY) < 8) return
        if (touch) {
          skipClick.current = true
          stop()
        } else begin()
      },
      { signal },
    )
    // Keep normal vertical scrolling until a long press has actually started.
    if (touch)
      card.addEventListener(
        'touchmove',
        (event) => {
          if (moving && event.cancelable) event.preventDefault()
        },
        { signal, passive: false },
      )
    window.addEventListener(
      'pointerup',
      (event) => {
        if (event.pointerId !== pointer) return
        x = event.clientX
        y = event.clientY
        const folder =
          moving && Math.hypot(x - fromX, y - fromY) >= 8 ? underPointer()?.dataset.dropFolder : undefined
        stop()
        if (folder !== undefined) drop(ids, folder)
      },
      { signal },
    )
    card.addEventListener('lostpointercapture', stop, { signal })
    window.addEventListener('pointercancel', stop, { signal })
    window.addEventListener('blur', stop, { signal })
    window.addEventListener('pointerdown', stop, { signal, capture: true })
    window.addEventListener(
      'keydown',
      (event) => {
        if (event.key === 'Escape') {
          event.preventDefault()
          stop()
        }
      },
      { signal },
    )
  }
  return { drag, chip, start, skipClick }
}
