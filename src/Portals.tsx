import { ArrowLeftRight, Orbit, Pencil, Plus, Trash2 } from 'lucide-react'
import { useLayoutEffect, useRef, useState, type PointerEvent } from 'react'
import { tr } from './i18n'
import { box, clamp, type Book, type Box, type Point, type Portal, type PortalEnd } from './model'
import { nameLimit } from './places'
import { PageBrowser } from './PageBrowser'
import { useCanvas } from './render'
import { Icon, Modal, type Base } from './ui'
import './portals.css'

const colors = ['#356955', '#5363b3', '#ad4a2d', '#894d95', '#216c8c']
export type End = 'from' | 'to'
export type Destination = { link: Portal; end: End }
export function opposite(end: End): End {
  return end === 'from' ? 'to' : 'from'
}
export function pointBox([x, y]: Point): Box {
  return [clamp(x - 0.005, 0, 0.99), clamp(y - 0.005, 0, 0.99), 0.01, 0.01]
}
function areaStyle([x, y, w, h]: Box) {
  return { left: x * 100 + '%', top: y * 100 + '%', width: w * 100 + '%', height: h * 100 + '%' }
}
function label(link: Portal, end: End) {
  return tr('{0} · {1}쪽으로 이동', link.name, link[end].page + 1)
}

export function PortalPins({
  links,
  page,
  arrival,
  jump,
}: {
  links: Portal[]
  page: number
  arrival?: Destination
  jump: (to: Destination) => void
}) {
  return links.map((link) =>
    (['from', 'to'] as const).map((end) => {
      const site = link[end]
      if (site.page !== page) return null
      const [x, y, w, h] = site.rect
      const active = arrival?.link.id === link.id && arrival.end === end
      const target = opposite(end)
      const title = label(link, target)
      const color = colors[link.color]
      return (
        <div key={end} className="portalPoint" data-arrived={active || undefined} style={{ color }}>
          {w > 0.01 && <span style={areaStyle(site.rect)} />}
          <button
            aria-label={title}
            title={title}
            style={{
              background: color,
              left: `clamp(14px, ${(x + w / 2) * 100}%, 100% - 14px)`,
              top: `clamp(14px, ${w > 0.01 ? y * 100 + '% - 15px' : (y + h / 2) * 100 + '%'}, 100% - 14px)`,
            }}
            onPointerDown={(e) => e.stopPropagation()}
            onPointerUp={(e) => e.stopPropagation()}
            onContextMenu={(e) => e.stopPropagation()}
            onClick={() => jump({ link, end: target })}
          >
            <Orbit size={17} />
          </button>
        </div>
      )
    }),
  )
}

type Props = Pick<Base, 'b' | 'edit'> & { close: () => void }

function Target({
  book,
  page,
  area,
  select,
}: {
  book: Book
  page: number
  area?: Box
  select: (area: Box | undefined) => void
}) {
  const { canvas, error } = useCanvas(book, page)
  const host = useRef<HTMLDivElement>(null)
  const start = useRef<Point | null>(null)
  useLayoutEffect(() => {
    if (canvas) host.current?.replaceChildren(canvas)
  }, [canvas])
  function point(e: PointerEvent): Point {
    const r = e.currentTarget.getBoundingClientRect()
    return [clamp((e.clientX - r.x) / r.width, 0, 1), clamp((e.clientY - r.y) / r.height, 0, 1)]
  }
  function update(e: PointerEvent) {
    if (!start.current || !e.isPrimary) return
    const r = e.currentTarget.getBoundingClientRect()
    const rect = box(start.current, point(e))
    select(rect[2] * r.width < 6 || rect[3] * r.height < 6 ? pointBox(point(e)) : rect)
  }
  if (!canvas) return <p>{error || tr('불러오는 중…')}</p>
  return (
    <div
      className="portalTarget"
      style={{
        width: `min(100%, ${(canvas.width / canvas.height) * 49}dvh)`,
        aspectRatio: String(canvas.width / canvas.height),
      }}
      onPointerDown={(e) => {
        if (!e.isPrimary || e.button !== 0) return
        e.currentTarget.setPointerCapture(e.pointerId)
        start.current = point(e)
        update(e)
      }}
      onPointerMove={update}
      onPointerUp={(e) => {
        if (e.isPrimary) {
          update(e)
          start.current = null
        }
      }}
      onPointerCancel={() => {
        start.current = null
        select(undefined)
      }}
    >
      <div className="image" ref={host} />
      {area && (
        <span className="selection" style={areaStyle(area)}>
          <Orbit size={18} />
        </span>
      )}
    </div>
  )
}

export function CreatePortal({ b, edit, from, close }: Props & { from: PortalEnd }) {
  const [page, pick] = useState<number>()
  const [area, select] = useState<Box>()
  const [name, rename] = useState('')
  const links = b.portals ?? []
  let number = 1
  while (links.some((link) => link.name === tr('포탈 {0}', number))) number++
  const fallback = tr('포탈 {0}', number)
  if (page === undefined) return <PageBrowser book={b} portal go={pick} close={close} />
  const target = page
  function save() {
    if (!area) return
    const available = colors.findIndex((_, i) => !links.some((l) => l.color === i))
    const link: Portal = {
      id: crypto.randomUUID(),
      name: name.trim() || fallback,
      color: available < 0 ? links.length % colors.length : available,
      from,
      to: { page: target, rect: area },
    }
    edit((d) => {
      ;(d.portals ??= []).push(link)
    })
    close()
  }
  return (
    <Modal wide title={tr('포탈 추가')} close={close}>
      <div className="portalSetup">
        <div className="spread">
          <span>
            {tr('{0}쪽', from.page + 1)} ↔ {tr('{0}쪽', page + 1)}
          </span>
          <button
            className="link"
            onClick={() => {
              pick(undefined)
              select(undefined)
            }}
          >
            {tr('쪽 다시 선택')}
          </button>
        </div>
        <small>{tr('도착할 곳을 누르거나 차트 영역을 드래그하세요.')}</small>
        <Target book={b} page={page} area={area} select={select} />
        <form
          className="placeEdit"
          onSubmit={(e) => {
            e.preventDefault()
            save()
          }}
        >
          <input
            aria-label={tr('포탈 이름')}
            placeholder={fallback}
            value={name}
            maxLength={nameLimit}
            onChange={(e) => rename(e.target.value)}
          />
          <button className="primary" disabled={!area}>
            {tr('저장')}
          </button>
        </form>
      </div>
    </Modal>
  )
}

export function PortalList({
  b,
  edit,
  close,
  add,
  jump,
}: Props & { add: () => void; jump: (to: Destination) => void }) {
  const [remove, setRemove] = useState<Portal>()
  const [draft, setDraft] = useState<Portal>()
  if (remove)
    return (
      <Modal title={tr('포탈')} close={() => setRemove(undefined)}>
        <p>{tr('‘{0}’ 항목을 삭제할까요?', remove.name)}</p>
        <div className="spread">
          <button className="soft" onClick={() => setRemove(undefined)}>
            {tr('취소')}
          </button>
          <button
            className="danger"
            onClick={() => {
              edit((d) => {
                d.portals = d.portals?.filter((l) => l.id !== remove.id)
              })
              setRemove(undefined)
              if (b.portals?.length === 1) close()
            }}
          >
            {tr('삭제')}
          </button>
        </div>
      </Modal>
    )
  return (
    <Modal title={tr('포탈')} close={close}>
      <div className="spread">
        <small>{tr('두 위치를 연결하는 양방향 책갈피예요.')}</small>
        <button className="link" onClick={add}>
          <Plus size={16} />
          {tr('포탈 추가')}
        </button>
      </div>
      {b.portals?.map((link) =>
        draft?.id === link.id ? (
          <form
            key={link.id}
            className="placeEdit"
            onSubmit={(e) => {
              e.preventDefault()
              if (!draft.name.trim()) return
              edit((d) => {
                const item = d.portals?.find((l) => l.id === link.id)
                if (item) item.name = draft.name.trim()
              })
              setDraft(undefined)
            }}
          >
            <input
              autoFocus
              aria-label={tr('포탈 이름')}
              value={draft.name}
              maxLength={nameLimit}
              onChange={(e) => setDraft({ ...draft, name: e.target.value })}
            />
            <button type="button" onClick={() => setDraft(undefined)}>
              {tr('취소')}
            </button>
            <button className="soft" disabled={!draft.name.trim()}>
              {tr('저장')}
            </button>
          </form>
        ) : (
          <div key={link.id} className="placeRow">
            <Orbit size={18} color={colors[link.color]} />
            <div className="portalLinks">
              <b>{link.name}</b>
              <div className="row">
                <button onClick={() => jump({ link, end: 'from' })}>
                  {tr('{0}쪽', link.from.page + 1)}
                </button>
                <ArrowLeftRight size={14} />
                <button onClick={() => jump({ link, end: 'to' })}>{tr('{0}쪽', link.to.page + 1)}</button>
              </div>
            </div>
            <Icon icon={Pencil} label={tr('{0} 이름 변경', link.name)} onClick={() => setDraft(link)} />
            <Icon icon={Trash2} label={tr('{0} 삭제', link.name)} onClick={() => setRemove(link)} />
          </div>
        ),
      )}
    </Modal>
  )
}
