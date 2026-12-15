import { useLayoutEffect, useRef } from 'react'
import type { LucideIcon } from 'lucide-react'
import { tr } from './i18n'
import './contextMenu.css'

export type MenuAnchor = { trigger: HTMLElement; x: number; y: number; fromButton?: boolean }
export type MenuAction<A extends string> = readonly [A, string, LucideIcon, boolean?]
export function ContextMenu<A extends string>({
  anchor,
  title,
  actions,
  dismiss,
  pick,
}: {
  anchor: MenuAnchor
  title: string
  actions: readonly MenuAction<A>[]
  dismiss: () => void
  pick: (action: A) => void
}) {
  const ref = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const menu = ref.current!
    const { x, y, trigger } = anchor
    const { width, height } = menu.getBoundingClientRect()
    const button = anchor.fromButton ? trigger.getBoundingClientRect() : undefined
    const left = x + width + 8 > window.innerWidth ? (button?.right ?? x) - width : x
    const top = y + height + 8 > window.innerHeight ? (button ? button.top - 4 : y) - height : y
    menu.style.left = Math.max(8, Math.min(left, window.innerWidth - width - 8)) + 'px'
    menu.style.top = Math.max(8, Math.min(top, window.innerHeight - height - 8)) + 'px'
    menu.querySelector('button')!.focus({ preventScroll: true })
    const outside = (event: Event) => {
      const target = event.target
      if (
        target instanceof Node &&
        !menu.contains(target) &&
        !(anchor.fromButton && trigger.contains(target))
      )
        dismiss()
    }
    const controller = new AbortController()
    const { signal } = controller
    // Let the paper consume a dismissing press before clearing the open menu.
    document.addEventListener('pointerdown', outside, { signal })
    document.addEventListener('scroll', outside, { capture: true, signal })
    window.addEventListener('resize', dismiss, { signal })
    window.addEventListener('blur', dismiss, { signal })
    return () => controller.abort()
  }, [anchor, dismiss])
  return (
    <div
      ref={ref}
      className="contextMenu"
      role="menu"
      aria-label={title}
      onContextMenu={(e) => e.preventDefault()}
      onKeyDown={(e) => {
        e.stopPropagation()
        if (e.key === 'Escape' || e.key === 'Tab') {
          e.preventDefault()
          dismiss()
          anchor.trigger.focus({ preventScroll: true })
          return
        }
        const items = Array.from(e.currentTarget.querySelectorAll('button'))
        const i = items.indexOf(document.activeElement as HTMLButtonElement)
        let next
        switch (e.key) {
          case 'ArrowDown':
            next = (i + 1) % items.length
            break
          case 'ArrowUp':
            next = (i + items.length - 1) % items.length
            break
          case 'Home':
            next = 0
            break
          case 'End':
            next = items.length - 1
            break
          default:
            return
        }
        e.preventDefault()
        items[next].focus()
      }}
    >
      <div className="contextMenuTitle" title={title}>
        {title}
      </div>
      {actions.map(([action, label, Icon, danger]) => (
        <button
          key={action}
          type="button"
          role="menuitem"
          tabIndex={-1}
          className={danger ? 'danger' : ''}
          onClick={() => pick(action)}
        >
          <Icon size={16} />
          {tr(label)}
        </button>
      ))}
    </div>
  )
}
