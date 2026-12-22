import { useRef, useState, useLayoutEffect, type PointerEvent } from 'react'
import { Check, Hand, Minus, Plus, Undo2, X } from 'lucide-react'
import { tr } from './i18n'
import { box, clamp, type Book, type Box, type Point, type Region } from './model'
import { parseRows, type Links } from './links'
import { useCanvas, detect } from './render'
import { Icon, Stepper } from './ui'
import { RepeatPicker, RepeatToggle } from './RepeatControls'
import { outerTimes, partialRanges, repeatPlan, validRepeat, type RepeatBlock } from './repeats'
import './links.css'

type Draft = (Box | undefined)[]
type Passage = { page: number; rect: Box }
type Group = { box: Box; tone: number; rows: number[] }

function groupName(rows: number[]) {
  return rows.length <= 6 ? tr('{0}단', rows.join(', ')) : tr('선택한 단 {0}개', rows.length)
}

function linkedGroups(areas: Draft, size: number) {
  const groups = new Map<string, Group>()
  areas.slice(0, size).forEach((box, i) => {
    if (!box) return
    const key = box.join(',')
    const group = groups.get(key) ?? { box, tone: groups.size % 8, rows: [] as number[] }
    group.rows.push(i + 1)
    groups.set(key, group)
  })
  return groups
}
function nextUnlinked(areas: Draft, size: number) {
  for (let i = 0; i < size; i++) if (!areas[i]) return i + 1
}
const style = ([x, y, w, h]: Box) => ({
  left: x * 100 + '%',
  top: y * 100 + '%',
  width: w * 100 + '%',
  height: h * 100 + '%',
})
function PassageView({
  book,
  source,
  areas,
  groups,
  selected,
  instruction,
  locked,
  hint,
  assign,
}: {
  book: Book
  source: Passage
  areas: Draft
  groups: Map<string, Group>
  selected: number[]
  instruction?: Box
  locked: boolean
  hint: string
  assign: (rect: Box) => void
}) {
  const { canvas, error, sizeMarks } = useCanvas(book, source.page)
  const host = useRef<HTMLCanvasElement>(null)
  const [zoom, setZoom] = useState(1)
  const [pan, setPan] = useState(false)
  const panOrigin = useRef<Point | null>(null)
  const [selection, draw] = useState<Box>()
  const [missed, setMissed] = useState(false)
  const start = useRef<{ id: number; p: Point } | null>(null)
  const [x, y, w, h] = source.rect
  useLayoutEffect(() => {
    if (selected.length !== 1) return
    const box = areas[selected[0] - 1]
    const el = host.current
    if (!el || !box) return
    const view = el.parentElement!.parentElement!
    const paper = el.getBoundingClientRect(),
      frame = view.getBoundingClientRect()
    const left = paper.x + paper.width * box[0] - frame.x,
      top = paper.y + paper.height * box[1] - frame.y
    if (top < 0 || top + paper.height * box[3] > view.clientHeight) view.scrollTop += top - 12
    if (left < 0 || left + paper.width * box[2] > view.clientWidth) view.scrollLeft += left - 12
  }, [canvas, selected.length, selected[0], zoom])
  useLayoutEffect(() => {
    const el = host.current
    if (!el || !canvas) return
    el.width = Math.max(1, Math.round(w * canvas.width))
    el.height = Math.max(1, Math.round(h * canvas.height))
    el.getContext('2d')!.drawImage(
      canvas,
      x * canvas.width,
      y * canvas.height,
      w * canvas.width,
      h * canvas.height,
      0,
      0,
      el.width,
      el.height,
    )
  }, [canvas, x, y, w, h])
  const point = (e: PointerEvent): Point => {
    const r = e.currentTarget.getBoundingClientRect()
    return [clamp((e.clientX - r.left) / r.width, 0, 1), clamp((e.clientY - r.top) / r.height, 0, 1)]
  }
  function range(e: PointerEvent): Box {
    const a = box(start.current!.p, point(e))
    // Vertical swipes select the full width. A rectangle can isolate a column.
    return a[2] < 0.06 ? [0, a[1], 1, a[3]] : a
  }
  function end(e: PointerEvent) {
    if (!start.current || start.current.id !== e.pointerId) return
    const area = range(e)
    const [mx, my] = point(e)
    const tap =
      Math.hypot(
        (mx - start.current.p[0]) * e.currentTarget.clientWidth,
        (my - start.current.p[1]) * e.currentTarget.clientHeight,
      ) < 5
    start.current = null
    draw(undefined)
    if (tap && host.current) {
      // Prefer the original rectangle, even when it spans wrapped lines or one column.
      const hit = [...groups.values()]
        .filter(({ box: [x, y, w, h] }) => mx >= x && mx <= x + w && my >= y && my <= y + h)
        .sort((a, b) => a.box[2] * a.box[3] - b.box[2] * b.box[3])[0]
      if (hit) return assign(hit.box)
      const pair = detect(host.current, [0, 0, 1, 1]).find(([a, b]) => a <= my && b >= my)
      if (pair) assign([0, pair[0], 1, pair[1] - pair[0]])
      else setMissed(true)
    } else if (area[3] * e.currentTarget.clientHeight >= 3) assign(area)
  }
  const chosen = new Set(
    instruction ? [instruction.join(',')] : selected.map((n) => areas[n - 1]?.join(',')),
  )
  return (
    <section className="workspace linkCanvas">
      <div className="readerBar spread">
        <b>{tr('{0}쪽', source.page + 1)}</b>
        <div className="row">
          <Icon label={tr('축소')} icon={Minus} disabled={zoom <= 1} onClick={() => setZoom(zoom - 0.5)} />
          <button onClick={() => setZoom(1)}>{zoom * 100}%</button>
          <Icon label={tr('확대')} icon={Plus} disabled={zoom >= 5} onClick={() => setZoom(zoom + 0.5)} />
        </div>
        <Icon label={tr('이동')} icon={Hand} aria-pressed={pan} onClick={() => setPan(!pan)} />
      </div>
      <div
        className="linkScroll"
        onPointerDown={(e) => {
          if (!pan || e.pointerType !== 'mouse') return
          const el = e.currentTarget
          el.setPointerCapture(e.pointerId)
          panOrigin.current = [el.scrollLeft + e.clientX, el.scrollTop + e.clientY]
        }}
        onPointerMove={(e) => {
          if (!panOrigin.current) return
          e.currentTarget.scrollTo(panOrigin.current[0] - e.clientX, panOrigin.current[1] - e.clientY)
        }}
        onLostPointerCapture={() => {
          panOrigin.current = null
        }}
      >
        {canvas ? (
          <div
            className={'linkPaper' + (pan || locked ? ' pan' : '')}
            style={{ width: zoom * 100 + '%' }}
            onPointerDown={(e) => {
              if (pan || locked || e.button !== 0) return
              if (!e.isPrimary) {
                start.current = null
                draw(undefined)
                return
              }
              e.currentTarget.setPointerCapture(e.pointerId)
              setMissed(false)
              start.current = { id: e.pointerId, p: point(e) }
            }}
            onPointerMove={(e) => {
              if (start.current?.id === e.pointerId) draw(range(e))
            }}
            onPointerUp={end}
            onPointerCancel={() => {
              start.current = null
              draw(undefined)
            }}
          >
            <canvas ref={host} />
            {sizeMarks?.map(([a, b, c, d], i) => {
              const left = Math.max(a, x),
                top = Math.max(b, y)
              const width = Math.min(a + c, x + w) - left,
                height = Math.min(b + d, y + h) - top
              if (width <= 0 || height <= 0) return null
              return (
                <span
                  key={i}
                  className="sizeMark"
                  aria-hidden="true"
                  style={style([(left - x) / w, (top - y) / h, width / w, height / h])}
                />
              )
            })}
            {[...groups].map(([key, group]) => (
              <i
                key={key}
                data-tone={group.tone}
                title={groupName(group.rows)}
                className={chosen.has(key) ? 'chosen' : ''}
                style={style(group.box)}
              />
            ))}
            {instruction && !groups.has(instruction.join(',')) && (
              <i className="chosen" style={style(instruction)} />
            )}
            {selection && <i className="chosen" style={style(selection)} />}
          </div>
        ) : (
          error || tr('불러오는 중…')
        )}
      </div>
      <small aria-live="polite">
        {pan
          ? tr('이동')
          : missed && !locked
            ? tr('줄을 찾지 못했어요. 지시문 위를 드래그해 주세요.')
            : hint}
      </small>
    </section>
  )
}

export function RowLinks({
  book,
  r,
  cancel,
  apply,
}: {
  book: Book
  r: Region
  cancel: () => void
  apply: (links: Links, times: number, ranges?: RepeatBlock[]) => void
}) {
  const [count, setCount] = useState(r.rows)
  const [times, setTimes] = useState(outerTimes(r))
  const [ranges, setRanges] = useState(() => partialRanges(r))
  const [expanded, expand] = useState(false)
  const [pendingRepeat, setPendingRepeat] = useState(false)
  const partial = ranges.length > 0
  const [primary, setPrimary] = useState<Draft>(r.links?.rows ?? [])
  const [secondary, setSecondary] = useState<Draft>(r.links?.partner?.rows ?? [])
  const [paired, pair] = useState(!!r.links?.partner)
  const [second, showSecond] = useState(false)
  // A PDF-first selection stays local until the row set is confirmed.
  const [instruction, setInstruction] = useState<{ box: Box; page: number }>()
  const [sequential, setSequential] = useState(false)
  const fields = useRef<HTMLDivElement>(null)
  const [target, setTarget] = useState<string>()
  const [undo, remember] = useState<{ areas: Draft; target?: string; page: number; sequential: boolean }>()
  const partner = r.links?.partner ?? book.reference
  const source = second && partner ? partner : r
  const size = Number.isInteger(count) && count > 0 && count <= 99999 ? count : 0
  const areas = second ? secondary : primary
  const update = second ? setSecondary : setPrimary
  const groups = linkedGroups(areas, size)
  const last =
    !r.repeatRange && times > 1 && r.links?.last && r.links.last < size ? r.links.last : undefined
  const spec = {
    rows: size,
    times,
    mode: r.mode,
    repeatRanges: partial ? ranges : undefined,
    links: { last },
  }
  const { total } = repeatPlan(spec)
  const valid = validRepeat(spec)
  const nextRow = nextUnlinked(areas, size)
  const input = target ?? (sequential && nextRow ? String(nextRow) : '')
  const selected = parseRows(input, size)
  const invalid = !!input.trim() && !selected.length
  const chosen = new Set(selected)
  const instructionKey = instruction?.box.join(',')
  const original = instructionKey ? (groups.get(instructionKey)?.rows ?? []) : []
  const removed = original.filter((n) => !chosen.has(n))
  const reassigned = instructionKey
    ? selected.filter((n) => areas[n - 1] && areas[n - 1]?.join(',') !== instructionKey)
    : []
  const changed = removed.length > 0 || original.length !== selected.length
  const linked = (list: Draft) => list.slice(0, size).filter(Boolean).length
  const complete = size > 0 && linked(primary) === size && (!paired || linked(secondary) === size)
  const [offset, setOffset] = useState(0)
  const page = Math.min(offset, Math.max(0, Math.ceil(size / 48) - 1))
  useLayoutEffect(() => {
    if (instruction) fields.current?.scrollTo(0, 0)
  }, [instruction])
  function toggle(n: number) {
    if (sequential && target === undefined && !chosen.has(n)) chosen.clear()
    if (chosen.has(n)) chosen.delete(n)
    else chosen.add(n)
    setTarget([...chosen].sort((a, b) => a - b).join(', '))
  }
  function switchSide(value: boolean) {
    showSecond(value)
    remember(undefined)
    setTarget(undefined)
    setOffset(0)
  }
  function closeInstruction() {
    setTarget(undefined)
    setInstruction(undefined)
    if (instruction) setOffset(instruction.page)
  }
  function assign(rect: Box) {
    if (!selected.length || instruction) {
      const rows = groups.get(rect.join(','))?.rows ?? []
      setInstruction({ box: rect, page: instruction?.page ?? page })
      setTarget(rows.join(', '))
      if (rows.length) setOffset(Math.floor((rows[0] - 1) / 48))
      return
    }
    connect(rect)
  }
  function connect(rect: Box) {
    const next = areas.slice()
    for (const n of removed) next[n - 1] = undefined
    for (const n of selected) next[n - 1] = rect
    remember({ areas, target: instruction ? undefined : target, page, sequential })
    update(next)
    setInstruction(undefined)
    setTarget(undefined)
    const nextNumber = nextUnlinked(next, size)
    if (nextNumber) setOffset(Math.floor((nextNumber - 1) / 48))
    else setSequential(false)
  }
  function parity(odd: boolean) {
    setTarget(
      Array.from({ length: Math.floor((size + Number(odd)) / 2) }, (_, i) => i * 2 + (odd ? 1 : 2)).join(
        ', ',
      ),
    )
  }
  const missing = size - linked(areas)
  function hint() {
    if (!size) return tr('단수 확인')
    if (expanded) return tr('반복할 첫 단과 끝 단을 단 번호로 선택하세요.')
    if (invalid) return tr('단 번호를 확인하세요.')
    if (instruction)
      return chosen.size
        ? tr('선택한 설명 · {0}', groupName(selected))
        : tr('이 설명을 볼 단 번호를 선택하세요.')
    if (chosen.size) return tr('{0}에서 볼 설명을 누르세요. 여러 줄은 드래그하세요.', groupName(selected))
    if (paired && !missing && !complete) return tr('다른 창에서도 남은 단에 설명을 연결하세요.')
    return complete
      ? tr('연결을 바꾸려면 설명이나 단 번호를 누르세요.')
      : tr('도안의 설명이나 단 번호를 먼저 누르세요. 여러 줄은 드래그하세요.')
  }
  return (
    <>
      <PassageView
        key={Number(second)}
        book={book}
        source={source}
        areas={areas}
        groups={groups}
        hint={hint()}
        selected={instruction || expanded ? [] : selected}
        instruction={instruction?.box}
        locked={expanded || !size || invalid || (!!instruction && changed)}
        assign={assign}
      />
      <aside className="regionEditor modal linkEditor" aria-label={tr('단마다 볼 설명')}>
        <div className="editorHeading">
          <h2>{instruction ? tr('이 설명은 몇 단에서 사용하나요?') : tr('단마다 볼 설명')}</h2>
          {!instruction && (
            <>
              <b className="linkTotal" aria-live="polite">
                {valid
                  ? r.mode === 3
                    ? tr('한 바퀴 {0}단', total)
                    : tr('총') + ' ' + total + tr('단')
                  : tr('단수 확인')}
              </b>
              <div className="grow" />
              <Icon
                label={tr('연결 되돌리기')}
                icon={Undo2}
                disabled={!undo}
                onClick={() => {
                  if (undo) {
                    update(undo.areas)
                    setTarget(undo.target)
                    setSequential(undo.sequential)
                    setOffset(undo.page)
                    remember(undefined)
                  }
                }}
              />
            </>
          )}
          <Icon label={tr('취소')} icon={X} onClick={instruction ? closeInstruction : cancel} />
        </div>
        <div className="editorFields" ref={fields}>
          {!instruction && (
            <>
              {paired && (
                <div className="manageNav">
                  <button aria-pressed={!second} onClick={() => switchSide(false)}>
                    A · {tr('{0}쪽', r.page + 1)} ({linked(primary)}/{size})
                  </button>
                  <button aria-pressed={second} onClick={() => switchSide(true)}>
                    B · {tr('{0}쪽', partner!.page + 1)} ({linked(secondary)}/{size})
                  </button>
                </div>
              )}
              <div className="linkCounts">
                <div>
                  <span>{tr('한 번에 뜰 단수')}</span>
                  <Stepper
                    label={tr('한 번에 뜰 단수')}
                    value={count}
                    change={(n) => {
                      setCount(n)
                      if (n < 2 && !partial) expand(false)
                      setTarget(undefined)
                      setOffset(0)
                      remember(undefined)
                    }}
                  />
                </div>
                <span aria-hidden="true">{r.mode === 3 ? '' : '×'}</span>
                {r.mode !== 3 && (
                  <div>
                    <span>{tr(partial ? '전체 반복' : '반복 횟수')}</span>
                    <Stepper label={tr('반복 횟수')} value={times} change={setTimes} />
                  </div>
                )}
              </div>
              {(size > 1 || partial) && (
                <div className="linkRepeats">
                  <RepeatToggle open={expanded} count={ranges.length} toggle={() => expand(!expanded)} />
                  {expanded && (
                    <RepeatPicker
                      key={size}
                      spec={spec}
                      pending={setPendingRepeat}
                      linked
                      nested
                      change={(blocks) => {
                        setRanges(blocks)
                      }}
                    />
                  )}
                </div>
              )}
              {!valid && partial && (
                <small className="danger">{tr('반복할 단의 범위를 확인하세요.')}</small>
              )}
            </>
          )}
          {!expanded && (
            <>
              <div className="spread linkStatus">
                {instruction ? (
                  <b>{tr('선택한 단 {0}개', selected.length)}</b>
                ) : nextRow ? (
                  <button
                    className="link"
                    onClick={() => {
                      setTarget(String(nextRow))
                      setOffset(Math.floor((nextRow - 1) / 48))
                    }}
                  >
                    {tr('남은 단 {0}개', missing)} →
                  </button>
                ) : (
                  <b aria-live="polite">{tr('{0}단 연결 완료', size)}</b>
                )}
                {!invalid && !!selected.length && (removed.length > 0 || reassigned.length > 0) && (
                  <small className="linkChange" role="status">
                    {!!removed.length && tr('연결 해제 {0}개', removed.length)}
                    {!!removed.length && !!reassigned.length && ' · '}
                    {!!reassigned.length && tr('설명 변경 {0}개', reassigned.length)}
                  </small>
                )}
                {!instruction && nextRow && (
                  <button
                    type="button"
                    className="sequentialLink"
                    aria-pressed={sequential}
                    onClick={() => {
                      setSequential(!sequential)
                      setTarget(undefined)
                      setOffset(Math.floor((nextRow - 1) / 48))
                    }}
                  >
                    {sequential && <Check size={14} />}
                    {tr('순서대로 연결')}
                  </button>
                )}
                {size > 48 && (
                  <div className="row">
                    <button disabled={!page} onClick={() => setOffset(page - 1)}>
                      ‹ {tr('이전')}
                    </button>
                    <button disabled={(page + 1) * 48 >= size} onClick={() => setOffset(page + 1)}>
                      {tr('다음')} ›
                    </button>
                  </div>
                )}
              </div>
              <div className="linkRows" role="group" aria-label={tr('단마다 볼 설명')}>
                {Array.from({ length: Math.min(48, size - page * 48) }, (_, i) => {
                  const n = page * 48 + i + 1
                  const key = areas[n - 1]?.join(',')
                  const group = key ? groups.get(key) : undefined
                  return (
                    <button
                      key={n}
                      className={group ? 'mapped' : ''}
                      data-tone={group?.tone}
                      data-large={n >= 1000 ? '' : undefined}
                      aria-description={group ? groupName(group.rows) : undefined}
                      aria-pressed={chosen.has(n)}
                      aria-label={tr('{0}단', n)}
                      onClick={() => toggle(n)}
                    >
                      {n}
                      {chosen.has(n) && <Check aria-hidden="true" />}
                    </button>
                  )
                })}
              </div>
              <div className="linkActions">
                <button className="soft" disabled={!size} onClick={() => parity(true)}>
                  {tr('홀수 단')}
                </button>
                <button className="soft" disabled={size < 2} onClick={() => parity(false)}>
                  {tr('짝수 단')}
                </button>
                <button className="soft" disabled={!size} onClick={() => setTarget('1-' + size)}>
                  {tr('모든 단')}
                </button>
                <button className="soft" disabled={!input} onClick={() => setTarget('')}>
                  {tr('선택 해제')}
                </button>
              </div>
              <label className="linkInput">
                {tr('연결할 단')}
                <input
                  value={input}
                  placeholder={complete ? tr('선택 사항') : '1, 5 / 2-4'}
                  aria-invalid={invalid}
                  onFocus={(e) => e.target.select()}
                  onChange={(e) => setTarget(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') e.currentTarget.blur()
                  }}
                />
              </label>
              {!instruction && partner && (
                <label className="linkPartner">
                  <input
                    type="checkbox"
                    checked={paired}
                    onChange={(e) => {
                      pair(e.target.checked)
                      switchSide(e.target.checked)
                    }}
                  />
                  {tr('참고 창의 설명도 연결하기')}
                </label>
              )}
            </>
          )}
        </div>
        <footer className="regionFooter">
          {instruction ? (
            <>
              <button onClick={closeInstruction}>{tr('선택 취소')}</button>
              <button
                className="primary"
                disabled={invalid || !selected.length}
                onClick={() => (changed ? connect(instruction.box) : closeInstruction())}
              >
                {original.length && !changed ? tr('확인') : tr('적용')}
              </button>
            </>
          ) : (
            <>
              <button onClick={cancel}>{tr('취소')}</button>
              <button
                className="primary"
                disabled={!valid || !complete || invalid || pendingRepeat}
                onClick={() =>
                  apply(
                    {
                      rows: primary.slice(0, size) as Box[],
                      last,
                      partner:
                        paired && partner
                          ? {
                              page: partner.page,
                              rect: partner.rect,
                              rows: secondary.slice(0, size) as Box[],
                            }
                          : undefined,
                    },
                    spec.times,
                    spec.repeatRanges,
                  )
                }
              >
                {tr('선택 적용')}
              </button>
            </>
          )}
        </footer>
      </aside>
    </>
  )
}
