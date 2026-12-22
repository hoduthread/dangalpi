import {
  useState,
  useRef,
  useLayoutEffect,
  type RefObject,
  type PointerEvent,
  type KeyboardEvent,
} from 'react'
import { Check, ChevronDown, GripHorizontal, Link2, Minus, StickyNote, Trash2, Type, X } from 'lucide-react'
import { tr } from './i18n'
import { clamp } from './model'
import { Icon, type Edit } from './ui'
import {
  maxText,
  stickyColors,
  defaultStickyFontSize,
  stickyFontSizes,
  shiftSticky,
  stickyLine,
  tabPosition,
  tabSize,
  type Sticky,
  type StickyAction,
} from './stickies'
import './stickies.css'

export function updateSticky(edit: Edit, id: string, patch: Partial<Sticky>) {
  edit((book) => {
    const n = book.stickies?.find((n) => n.id === id)
    if (n) Object.assign(n, patch)
  })
}

// The bar lives outside the clipped PDF page. Measure the rendered note so
// dragging, zooming and the compact folded tab all use the same anchor.
function useStickyBar(view: RefObject<HTMLDivElement | null>, folded: boolean) {
  const bar = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const frame = view.current!
    const menu = bar.current!
    const anchor = frame.querySelector<HTMLElement>(folded ? '.stickyTab.selected' : '.paperNote.selected')
    if (!anchor) return
    const phone = window.matchMedia('(max-width: 660px)')
    const viewport = window.visualViewport
    function position() {
      const bounds = frame.getBoundingClientRect()
      const top = Math.max(0, (viewport?.offsetTop ?? 0) - bounds.top) + 8
      const bottom =
        Math.min(
          frame.clientHeight,
          viewport ? viewport.offsetTop + viewport.height - bounds.top : frame.clientHeight,
        ) - 8
      const maxY = Math.max(top, bottom - menu.offsetHeight)
      let x = (frame.clientWidth - menu.offsetWidth) / 2
      let y = maxY
      if (!phone.matches) {
        const rect = anchor!.getBoundingClientRect()
        const above = rect.top - bounds.top - menu.offsetHeight - 10
        const below = rect.bottom - bounds.top + 10
        x = clamp(
          rect.left - bounds.left + (rect.width - menu.offsetWidth) / 2,
          76,
          frame.clientWidth - menu.offsetWidth - 8,
        )
        y = clamp(above >= top || (below > maxY && top - above < below - maxY) ? above : below, top, maxY)
      }
      menu.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`
    }
    position()
    const resize = new ResizeObserver(position)
    for (const el of [frame, menu, anchor]) resize.observe(el)
    const move = new MutationObserver(position)
    move.observe(anchor, { attributeFilter: ['style'] })
    frame.addEventListener('scroll', position)
    phone.addEventListener('change', position)
    viewport?.addEventListener('resize', position)
    viewport?.addEventListener('scroll', position)
    return () => {
      resize.disconnect()
      move.disconnect()
      frame.removeEventListener('scroll', position)
      phone.removeEventListener('change', position)
      viewport?.removeEventListener('resize', position)
      viewport?.removeEventListener('scroll', position)
    }
  }, [view, folded])
  return bar
}

export function StickyBar({
  note,
  edit,
  close,
  view,
  connecting,
  connect,
}: {
  note: Sticky
  edit: Edit
  close: () => void
  view: RefObject<HTMLDivElement | null>
  connecting: boolean
  connect: (next: boolean) => void
}) {
  const [deleting, ask] = useState(false)
  const [colors, palette] = useState(false)
  const bar = useStickyBar(view, note.folded)
  return (
    <div ref={bar} className="stickyBar" role="group" aria-label={tr('붙임 메모 설정')}>
      {deleting ? (
        <>
          <span>{tr('이 붙임 메모를 지울까요?')}</span>
          <button onClick={() => ask(false)}>{tr('취소')}</button>
          <button
            className="removeSticky"
            onClick={() => {
              edit((b) => (b.stickies = b.stickies?.filter((n) => n.id !== note.id)))
              close()
            }}
          >
            {tr('삭제')}
          </button>
        </>
      ) : connecting ? (
        <>
          <span>{tr('선으로 연결할 곳을 누르세요.')}</span>
          <button onClick={() => connect(false)}>{tr('취소')}</button>
        </>
      ) : colors || note.folded ? (
        <>
          {stickyColors.map((name, i) => (
            <button
              key={name}
              className="stickySwatch"
              data-paper={i}
              aria-label={tr(name)}
              title={tr(name)}
              aria-pressed={i === note.color}
              onClick={() => {
                updateSticky(edit, note.id, { color: i })
                if (note.folded) close()
                else palette(false)
              }}
            >
              <i>{i === note.color && <Check size={16} />}</i>
            </button>
          ))}
          <Icon label={tr('닫기')} icon={X} onClick={note.folded ? close : () => palette(false)} />
        </>
      ) : (
        <>
          <button
            className="stickySwatch paperColor"
            data-paper={note.color}
            aria-label={tr('메모 색상')}
            title={tr('배경색')}
            onClick={() => palette(true)}
          >
            <i />
            <ChevronDown size={16} />
          </button>
          <select
            aria-label={tr('메모 배경')}
            value={note.transparent ? 'clear' : 'solid'}
            onChange={(e) => updateSticky(edit, note.id, { transparent: e.target.value === 'clear' })}
          >
            <option value="solid">{tr('불투명')}</option>
            <option value="clear">{tr('반투명')}</option>
          </select>
          <label className="noteFontSize" title={tr('글자 크기')}>
            <Type size={16} aria-hidden="true" />
            <select
              aria-label={tr('글자 크기')}
              value={note.fontSize ?? defaultStickyFontSize}
              onChange={(e) => updateSticky(edit, note.id, { fontSize: Number(e.target.value) })}
            >
              {stickyFontSizes.map((size) => (
                <option key={size} value={size}>
                  {size}
                </option>
              ))}
            </select>
          </label>
          <button
            aria-label={tr('연결선')}
            title={tr('연결선')}
            aria-pressed={note.linked}
            onClick={() => {
              if (note.linked) updateSticky(edit, note.id, { linked: false })
              else connect(true)
            }}
          >
            <Link2 size={16} />
          </button>
          <Icon label={tr('붙임 메모 삭제')} icon={Trash2} onClick={() => ask(true)} />
          <button className="noteDone" onClick={close}>
            <Check size={16} />
            {tr('완료')}
          </button>
        </>
      )}
    </div>
  )
}

type NoteProps = {
  turn: number
  note: Sticky
  active: boolean
  interactive: boolean
  width: number
  height: number
  edit: Edit
  select: (id: string) => void
  close: () => void
}
type Drag = {
  id: number
  action: StickyAction
  x: number
  y: number
  original: Sticky
  moved: boolean
  start: number
}

export function PageNote({
  turn,
  note,
  active,
  interactive,
  width,
  height,
  edit,
  select,
  close,
}: NoteProps) {
  const [draft, show] = useState<Partial<Sticky>>()
  const grab = useRef<Drag | null>(null)
  const skipClick = useRef(false)
  const firstTap = useRef<{ time: number; x: number; y: number } | null>(null)
  const n = { ...note, ...draft }
  const [left, top, w, h] = n.rect
  const [a, b] = n.target
  const change = (patch: Partial<Sticky>) => updateSticky(edit, n.id, patch)
  const enabled = interactive && !n.folded
  const label = n.text.trim().slice(0, 50)
  function dragDelta(dx: number, dy: number) {
    const [x, y] = [
      [dx, dy],
      [dy, -dx],
      [-dx, -dy],
      [-dy, dx],
    ][turn]
    return [x / width, y / height] as const
  }
  function handle(action: StickyAction) {
    function moved(d: Drag, e: PointerEvent) {
      // Allow a little finger jitter. A drag returning to its start is still a drag.
      d.moved ||= Math.hypot(e.clientX - d.x, e.clientY - d.y) > (action === 'tab' ? 6 : 2)
      return d.moved
    }
    function delta(e: PointerEvent) {
      const d = grab.current!
      return shiftSticky(
        d.original,
        d.action,
        ...dragDelta(e.clientX - d.x, e.clientY - d.y),
        width,
        height,
      )
    }
    return {
      onPointerDown: (e: PointerEvent<HTMLButtonElement>) => {
        e.stopPropagation()
        if (!interactive || !e.isPrimary || e.button !== 0) return
        skipClick.current = false
        e.currentTarget.setPointerCapture(e.pointerId)
        grab.current = {
          id: e.pointerId,
          action,
          x: e.clientX,
          y: e.clientY,
          original: n,
          moved: false,
          start: e.timeStamp,
        }
      },
      onPointerMove: (e: PointerEvent) => {
        const d = grab.current
        if (d?.id === e.pointerId && moved(d, e)) show(delta(e))
      },
      onPointerUp: (e: PointerEvent) => {
        if (grab.current?.id !== e.pointerId) return
        const d = grab.current
        if (interactive && moved(d, e)) {
          firstTap.current = null
          skipClick.current = true
          change(delta(e))
        } else if (interactive && action === 'tab') {
          if (!skipClick.current && e.timeStamp - d.start >= 500) {
            skipClick.current = true
            select(n.id)
          }
        } else if (interactive && !active) select(n.id)
        grab.current = null
        show(undefined)
      },
      onLostPointerCapture: (e: PointerEvent) => {
        if (grab.current?.id !== e.pointerId) return
        grab.current = null
        show(undefined)
      },
      onKeyDown: (e: KeyboardEvent) => {
        const direction: Record<string, [number, number]> = {
          ArrowUp: [0, -1],
          ArrowDown: [0, 1],
          ArrowLeft: [-1, 0],
          ArrowRight: [1, 0],
        }
        const step = direction[e.key]
        if (!step) return
        e.preventDefault()
        const size = e.shiftKey ? 12 : 3
        change(shiftSticky(n, action, ...dragDelta(step[0] * size, step[1] * size), width, height))
      },
    }
  }
  const stop = (e: PointerEvent) => e.stopPropagation()
  function fold() {
    firstTap.current = null
    change({ folded: true })
    if (active) close()
  }
  // The note is a sibling of the ink, so its drag never fires a row tap.
  if (n.folded) {
    const [x, y] = tabPosition(n, width, height)
    const hint = tr('눌러서 펼치기 · 끌어서 이동 · 길게 누르거나 우클릭해서 배경색 변경')
    return (
      <button
        data-paper={n.color}
        className={active ? 'stickyTab selected' : 'stickyTab'}
        disabled={!interactive}
        style={{ left: x, top: y, width: tabSize, height: tabSize }}
        aria-label={tr('붙임 메모 펼치기')}
        aria-description={hint}
        title={label ? label + '\n' + hint : hint}
        {...handle('tab')}
        onContextMenu={(e) => {
          e.preventDefault()
          if (!interactive || grab.current?.moved) return
          skipClick.current = true
          select(n.id)
        }}
        onClick={(e) => {
          if (e.detail && skipClick.current) return
          change({ folded: false })
          if (active) close()
        }}
      >
        <StickyNote size={18} />
      </button>
    )
  }
  const pw = w * width,
    ph = h * height
  const fontSize = n.fontSize ?? defaultStickyFontSize
  // Keep handles usable for a note made at a different zoom or on a larger screen.
  const shownW = active ? Math.min(width, Math.max(pw, 116)) : pw
  const shownH = active ? Math.min(height, Math.max(ph, 72 + fontSize * 1.45)) : ph
  const x = Math.min(width - shownW, left * width),
    y = Math.min(height - shownH, top * height)
  const wire =
    n.linked && stickyLine({ ...n, rect: [x / width, y / height, shownW / width, shownH / height] })
  // A short bend keeps a horizontal connector from striking through a row of text.
  const bend =
    wire && Math.abs(wire[1] - b) * height < 8
      ? Math.min(20, width * 0.026, Math.abs(wire[0] - a) * width * 0.4) * (b < 0.5 ? 1 : -1)
      : 0
  return (
    <>
      {wire && (
        <svg className="stickyWire" width={width} height={height} aria-hidden="true">
          <path
            d={`M ${a * width} ${b * height} C ${a * width} ${b * height + bend} ${wire[0] * width} ${wire[1] * height + bend} ${wire[0] * width} ${wire[1] * height}`}
          />
          <circle cx={a * width} cy={b * height} r={4.5} />
        </svg>
      )}
      {n.linked && active && (
        <button
          className="stickyTarget"
          aria-label={tr('연결점 이동')}
          style={{ left: a * width, top: b * height }}
          {...handle('target')}
        />
      )}
      <div
        className={
          'paperNote' +
          (active ? ' selected' : '') +
          (n.transparent ? ' translucent' : '') +
          (pw < 108 || ph < 60 ? ' mini' : '')
        }
        data-paper={n.color}
        inert={!enabled}
        onPointerDown={stop}
        onKeyDownCapture={() => {
          firstTap.current = null
        }}
        onClickCapture={(e) => {
          // The first tap swaps the read button for the editor. Track the pair
          // across that swap, but leave double-clicks begun in text to the browser.
          const previous = firstTap.current
          firstTap.current = null
          if (!e.detail || !enabled) return
          if (
            active &&
            previous &&
            e.timeStamp - previous.time < 350 &&
            Math.hypot(e.clientX - previous.x, e.clientY - previous.y) < 16
          ) {
            e.stopPropagation()
            fold()
          } else if (!active) {
            firstTap.current = { time: e.timeStamp, x: e.clientX, y: e.clientY }
          }
        }}
        style={{ left: x, top: y, width: shownW, height: shownH, fontSize }}
      >
        {active ? (
          <>
            <button
              className="moveNote"
              {...handle('move')}
              aria-label={tr('붙임 메모 이동')}
              title={tr('붙임 메모 이동')}
            >
              <GripHorizontal size={18} />
            </button>
            <button
              className="foldNote"
              title={tr('붙임 메모 접기')}
              aria-label={tr('붙임 메모 접기')}
              onClick={fold}
            >
              <Minus size={18} />
            </button>
            <textarea
              autoFocus
              value={n.text}
              aria-label={tr('붙임 메모 내용')}
              maxLength={maxText}
              placeholder={tr('빈 메모로 두어도 돼요.')}
              onChange={(e) => {
                firstTap.current = null
                change({ text: e.target.value })
              }}
              onKeyDown={(e) => {
                if (e.key === 'Escape' && !e.nativeEvent.isComposing) {
                  e.stopPropagation()
                  close()
                }
              }}
            />
            <button className="sizeNote" aria-label={tr('붙임 메모 크기 조절')} {...handle('resize')}>
              <svg
                width="16"
                height="16"
                viewBox="0 0 16 16"
                aria-hidden="true"
                stroke="currentColor"
                strokeLinecap="round"
              >
                <path d="M3 13 13 3M9 13l4-4" />
              </svg>
            </button>
          </>
        ) : (
          <button className="noteRead" aria-label={tr('붙임 메모 편집')} onClick={() => select(n.id)}>
            <span>{n.text}</span>
          </button>
        )}
      </div>
    </>
  )
}
