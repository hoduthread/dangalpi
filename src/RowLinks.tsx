import { useRef, useState, useLayoutEffect, type PointerEvent } from 'react'
import { Hand, Minus, Plus, Undo2, X } from 'lucide-react'
import { tr } from './i18n'
import { box, clamp, type Book, type Box, type Point, type Region } from './model'
import { parseRows, type Links } from './links'
import { useCanvas, detect, useSuggestion } from './render'
import type { Suggestion } from './suggest'
import { Icon, NumberField } from './ui'
import './links.css'

type Draft = (Box | undefined)[]
type Passage = { page: number; rect: Box }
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
  selected,
  assign,
}: {
  book: Book
  source: Passage
  areas: Draft
  selected: number[]
  assign: (rect: Box) => void
}) {
  const { canvas, error, sizeMarks } = useCanvas(book, source.page)
  const host = useRef<HTMLCanvasElement>(null)
  const [zoom, setZoom] = useState(1)
  const [pan, setPan] = useState(false)
  const panOrigin = useRef<Point | null>(null)
  const [selection, draw] = useState<Box>()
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
      const pair = detect(host.current, [0, 0, 1, 1]).find(([a, b]) => a <= my && b >= my)
      if (pair) assign([0, pair[0], 1, pair[1] - pair[0]])
    } else if (area[3] * e.currentTarget.clientHeight >= 3) assign(area)
  }
  const chosen = new Set(selected.map((n) => areas[n - 1]?.join(',')))
  const unique = new Map(areas.filter((a): a is Box => !!a).map((a) => [a.join(','), a]))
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
            className={'linkPaper' + (pan ? ' pan' : '')}
            style={{ width: zoom * 100 + '%' }}
            onPointerDown={(e) => {
              if (pan || !selected.length || e.button !== 0) return
              if (!e.isPrimary) {
                start.current = null
                draw(undefined)
                return
              }
              e.currentTarget.setPointerCapture(e.pointerId)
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
            {sizeMarks?.map(([sx, sy, sw, sh], i) => {
              const left = Math.max(sx, x),
                top = Math.max(sy, y)
              const width = Math.min(sx + sw, x + w) - left,
                height = Math.min(sy + sh, y + h) - top
              return width > 0 && height > 0 ? (
                <span
                  key={i}
                  className="sizeMark"
                  style={style([(left - x) / w, (top - y) / h, width / w, height / h])}
                />
              ) : null
            })}
            {[...unique].map(([key, a]) => (
              <i key={key} className={chosen.has(key) ? 'chosen' : ''} style={style(a)} />
            ))}
            {selection && <i className="chosen" style={style(selection)} />}
          </div>
        ) : (
          error || tr('불러오는 중…')
        )}
      </div>
      <small>{pan ? tr('이동') : tr('여러 줄은 한 번에 드래그하세요. 한 줄은 눌러도 돼요.')}</small>
    </section>
  )
}

export function RowLinks({
  book,
  r,
  proposal,
  allowSize,
  cancel,
  apply,
}: {
  book: Book
  r: Region
  proposal?: Suggestion
  allowSize: boolean
  cancel: () => void
  apply: (links: Links, useSize: boolean) => void
}) {
  const [count, setCount] = useState(proposal?.rows.length ?? r.rows)
  const [useSize, chooseSize] = useState(true)
  const sizeInfo = proposal?.rows.length === count ? proposal?.size : undefined
  const [primary, setPrimary] = useState<Draft>(r.links?.rows ?? proposal?.rows ?? [])
  const [secondary, setSecondary] = useState<Draft>(r.links?.partner?.rows ?? [])
  const [paired, pair] = useState(!!r.links?.partner)
  const [second, showSecond] = useState(false)
  const firstGap = proposal?.rows.findIndex((v) => !v) ?? -1
  const [target, setTarget] = useState(String(firstGap + 1 || 1))
  const [undo, remember] = useState<{ areas: Draft; target: string }>()
  const partner = r.links?.partner ?? book.reference
  const partnerResult = useSuggestion(book, paired && !r.links?.partner ? partner : undefined)
  const [partnerDraft, setPartnerDraft] = useState<Suggestion>()
  const draft = second ? partnerDraft : proposal
  const source = second && partner ? partner : r
  const size = Number.isInteger(count) && count > 0 && count <= 99999 ? count : 0
  const areas = second ? secondary : primary
  const update = second ? setSecondary : setPrimary
  const selected = parseRows(target, size)
  const chosen = new Set(selected)
  const linked = (list: Draft) => list.slice(0, size).filter(Boolean).length
  const complete = size > 0 && linked(primary) === size && (!paired || linked(secondary) === size)
  const [offset, setOffset] = useState(Math.floor(Math.max(0, firstGap) / 48))
  const page = Math.min(offset, Math.max(0, Math.ceil(size / 48) - 1))
  function select(n: number) {
    setTarget(String(n))
    setOffset(Math.floor((n - 1) / 48))
  }
  function switchSide(value: boolean) {
    showSecond(value)
    remember(undefined)
    select(1)
  }
  function assign(rect: Box) {
    if (!selected.length) return
    const next = areas.slice()
    for (const n of selected) next[n - 1] = rect
    remember({ areas, target })
    update(next)
    for (let i = 0; i < size; i++) {
      const j = (selected[0] + i) % size
      if (!next[j]) {
        select(j + 1)
        break
      }
    }
  }
  function parity(odd: boolean) {
    setTarget(
      Array.from({ length: Math.floor((size + Number(odd)) / 2) }, (_, i) => i * 2 + (odd ? 1 : 2)).join(
        ', ',
      ),
    )
  }
  const missing = size - linked(areas)
  const current = selected[0]
  const origin =
    selected.length === 1 && draft && areas[current - 1] === draft.rows[current - 1]
      ? draft.sources[current - 1]
      : undefined
  function usePartner() {
    const other = partnerResult.suggestion
    if (!other || size !== other.rows.length) return
    setPartnerDraft(other)
    setSecondary(other.rows.map((box, i) => secondary[i] ?? box))
    remember(undefined)
    select(1)
  }
  return (
    <>
      <PassageView
        key={Number(second)}
        book={book}
        source={source}
        areas={areas.slice(0, size)}
        selected={selected}
        assign={assign}
      />
      <aside className="regionEditor modal linkEditor" aria-label={tr('단 연결')}>
        <div className="editorHeading">
          <h2>{draft ? tr('자동 연결 검토') : tr('단 연결')}</h2>
          <div className="grow" />
          <Icon
            label={tr('연결 되돌리기')}
            icon={Undo2}
            disabled={!undo}
            onClick={() => {
              if (undo) {
                update(undo.areas)
                setTarget(undo.target)
                remember(undefined)
              }
            }}
          />
          <Icon label={tr('취소')} icon={X} onClick={cancel} />
        </div>
        <div className="editorFields">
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
          {second && !partnerDraft && missing > 0 && partnerResult.checking && (
            <small>{tr('단 번호를 찾는 중…')}</small>
          )}
          {second &&
            !partnerDraft &&
            missing > 0 &&
            partnerResult.suggestion &&
            (partnerResult.suggestion.rows.length === size ? (
              <button className="soft" onClick={usePartner}>
                {tr('참고 창의 빈 단 자동 연결')}
              </button>
            ) : (
              <small className="danger">{tr('참고 창의 단수가 달라요. 직접 연결해 주세요.')}</small>
            ))}
          {sizeInfo && book.sizeChoice && !second && (
            <div className="sizeHint">
              <b>
                {book.sizeChoice.labels[book.sizeChoice.index]} · {tr('반복 {0}회', sizeInfo.times)}
                {sizeInfo.target && ' · ' + tr('원문 목표 {0}코', sizeInfo.target)}
              </b>
              {sizeInfo.initial && sizeInfo.delta && (
                <small>
                  {tr(
                    '시작 {0}코 · {1}단마다 {2}코',
                    sizeInfo.initial,
                    count,
                    (sizeInfo.delta > 0 ? '+' : '') + sizeInfo.delta,
                  )}
                </small>
              )}
              {sizeInfo.times === 0 ? (
                <small>{tr('이 사이즈는 0회예요. 이 구간은 건너뛰세요.')}</small>
              ) : (
                allowSize && (
                  <label className="linkPartner">
                    <input
                      type="checkbox"
                      checked={useSize}
                      onChange={(e) => chooseSize(e.target.checked)}
                    />
                    {tr('이 값으로 시작')}
                  </label>
                )
              )}
            </div>
          )}
          {draft && (
            <div className="autoSummary" aria-live="polite">
              <b>{tr('번호를 눌러 확인하고, 틀린 곳만 다시 그리세요.')}</b>
              {draft.inferred && size === draft.rows.length && (
                <span>{tr('공통 지시를 보고 마지막 {0}단을 추가했어요. 단수를 확인하세요.', size)}</span>
              )}
              {draft.last && <span>{tr('마지막 반복은 {0}단까지라는 안내가 있어요.', draft.last)}</span>}
              {!!origin && origin !== current && (
                <strong>{tr('{0}단 → 원문 {1}단', current, origin)}</strong>
              )}
            </div>
          )}
          <div className="fields">
            <NumberField
              label={tr('한 번에 뜰 단수')}
              n={count}
              change={(n) => {
                setCount(n)
                select(1)
                remember(undefined)
              }}
            />
            <label>
              {tr('연결할 단')}
              <input
                value={target}
                placeholder="1, 5"
                aria-invalid={!selected.length}
                onFocus={(e) => e.target.select()}
                onChange={(e) => setTarget(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') e.currentTarget.blur()
                }}
              />
            </label>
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
          </div>
          <small className={selected.length ? '' : 'danger'}>
            {tr('반복 안의 번호를 1, 5 또는 2-4처럼 입력한 뒤 원문을 드래그하세요.')}
          </small>
          <div className="spread">
            {missing ? (
              <button
                className="link"
                onClick={() => {
                  for (let i = 0; i < size; i++)
                    if (!areas[i]) {
                      select(i + 1)
                      break
                    }
                }}
              >
                {tr('남은 단 {0}개', missing)} →
              </button>
            ) : (
              <b aria-live="polite">{tr('연결한 단 {0}개', size)}</b>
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
          <div className="linkRows">
            {Array.from({ length: Math.min(48, size - page * 48) }, (_, i) => {
              const n = page * 48 + i + 1
              return (
                <button
                  key={n}
                  className={areas[n - 1] ? 'mapped' : draft ? 'unlinked' : ''}
                  aria-pressed={chosen.has(n)}
                  aria-label={tr('{0}단', n)}
                  onClick={() => select(n)}
                >
                  {n}
                  {draft &&
                    draft.sources[n - 1] !== n &&
                    !!draft.sources[n - 1] &&
                    areas[n - 1] === draft.rows[n - 1] && <small>↳{draft.sources[n - 1]}</small>}
                </button>
              )
            })}
          </div>
          {partner && (
            <label className="linkPartner">
              <input
                type="checkbox"
                checked={paired}
                onChange={(e) => {
                  pair(e.target.checked)
                  switchSide(e.target.checked)
                }}
              />
              {tr('참고 창도 같은 단으로 연결')}
            </label>
          )}
          {!partner && (
            <small>{tr('다른 무늬도 함께 보려면 먼저 작업 관리에서 참고 고정을 해 주세요.')}</small>
          )}
        </div>
        <footer className="regionFooter">
          <button onClick={cancel}>{tr('취소')}</button>
          <button
            className="primary"
            disabled={!complete || !selected.length || (allowSize && sizeInfo?.times === 0)}
            onClick={() =>
              apply(
                {
                  rows: primary.slice(0, size) as Box[],
                  last: r.links?.last && r.links.last < size ? r.links.last : undefined,
                  partner:
                    paired && partner
                      ? { page: partner.page, rect: partner.rect, rows: secondary.slice(0, size) as Box[] }
                      : undefined,
                },
                allowSize && useSize && !!sizeInfo?.times,
              )
            }
          >
            {tr('연결 적용')}
          </button>
        </footer>
      </aside>
    </>
  )
}
