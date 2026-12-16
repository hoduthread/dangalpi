import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent } from 'react'
import {
  ArrowLeft,
  BookOpen,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  ExternalLink,
  GripHorizontal,
  Search,
  Star,
  X,
} from 'lucide-react'
import { tr } from './i18n'
import { clamp, type Region } from './model'
import { chartStitches, increases, matches, names, type Stitch, type Increase } from './stitchEntries'
import { Icon } from './ui'
import './stitchGuide.css'

const starKey = 'dangalpi.stitchFavorites'
function readStars(): string[] {
  try {
    const saved = JSON.parse(localStorage.getItem(starKey) ?? '[]')
    return Array.isArray(saved) ? saved.filter((s) => typeof s === 'string') : []
  } catch {
    return []
  }
}

function Tutorial({ code, name }: { code: string; name: string }) {
  const query = encodeURIComponent([tr('대바늘 뜨는 법'), code, tr(name)].join(' '))
  return (
    <a
      className="stitchVideo"
      target="_blank"
      rel="noopener noreferrer"
      href={'https://www.youtube.com/results?search_query=' + query}
    >
      {tr('동영상 찾기')} <ExternalLink size={14} />
    </a>
  )
}

// Schematic view from above. The knitter is at the bottom of both drawings.
function LiftDiagram({ left }: { left: boolean }) {
  return (
    <svg className="liftDiagram" viewBox="0 0 132 75" aria-hidden="true">
      <g fill="none" strokeLinecap="round" strokeLinejoin="round">
        <path
          d="M10 51Q15 60 23 47L32 27Q36 18 42 27L49 43M83 43L90 27Q96 18 100 27L109 47Q117 60 122 51"
          stroke="#b9aea1"
          strokeWidth="4"
        />
        <path d="M47 40Q66 44 85 40" stroke="#b7603d" strokeWidth="5" />
        <g transform={left ? '' : 'translate(0 80) scale(1 -1)'}>
          <path d="M66 63V19M59 26L66 18L73 26" stroke="white" strokeWidth="7" />
          <path d="M66 63V19M59 26L66 18L73 26" stroke="currentColor" strokeWidth="3" />
        </g>
      </g>
      <text x="66" y="12">
        {tr('뒤쪽')}
      </text>
      <text x="66" y="75">
        {tr('내 쪽')}
      </text>
    </svg>
  )
}
function LoopDiagram({ back }: { back: boolean }) {
  return (
    <svg className="liftDiagram" viewBox="0 10 132 56" aria-hidden="true">
      <g fill="none" strokeLinecap="round">
        <path
          d="M44 38C44 12 88 12 88 38"
          stroke={back ? 'currentColor' : '#c7b9a9'}
          strokeWidth={back ? 6 : 4}
        />
        <path d="M10 33H99L119 38L99 43H10Z" fill="#e9d6b5" stroke="#a98a61" />
        <path
          d="M44 38C44 64 88 64 88 38"
          stroke={back ? '#c7b9a9' : 'currentColor'}
          strokeWidth={back ? 4 : 6}
        />
      </g>
    </svg>
  )
}

function Compare({
  initial,
  purlFirst,
  choose,
}: {
  initial: Increase
  purlFirst: boolean
  choose: (s: Increase) => void
}) {
  const [purl, toggle] = useState(purlFirst)
  return (
    <>
      <div className="stitchTabs">
        <button aria-pressed={!purl} onClick={() => toggle(false)}>
          M1L · M1R
        </button>
        <button aria-pressed={purl} onClick={() => toggle(true)}>
          M1Lp · M1Rp
        </button>
      </div>
      <p>{tr('두 코 사이의 가로실을 주워요. 아래가 내 쪽이에요.')}</p>
      <div className="liftPair">
        {increases.map((entry) => {
          const left = entry.code === 'M1L'
          const code = entry.code + (purl ? 'p' : '')
          return (
            <button
              type="button"
              key={entry.code}
              aria-label={code}
              aria-pressed={initial === entry}
              onClick={() => choose(entry)}
            >
              <b>
                {left ? '↖' : '↗'} {code}
              </b>
              <small>
                {tr(entry.name)} · {tr('{0}코', '+1')}
              </small>
              <LiftDiagram left={left} />
              <strong>{tr(entry.pick)}</strong>
              <small>{tr('왼바늘로 줍기')}</small>
              <LoopDiagram back={left} />
              <strong>{tr(purl ? entry.purl : entry.knit)}</strong>
              <small>{tr('오른바늘로 뜨기')}</small>
            </button>
          )
        })}
      </div>
      <div className="stitchHow">
        <b>
          {initial.code}
          {purl ? 'p' : ''}
        </b>
        <p>
          {tr(
            initial.code === 'M1L'
              ? '왼바늘 끝을 내 쪽에서 뒤쪽으로 넣어 가로실을 들어 올리세요.'
              : '왼바늘 끝을 뒤쪽에서 내 쪽으로 넣어 가로실을 들어 올리세요.',
          )}{' '}
          {tr(
            initial.code === 'M1L' ? '오른바늘로 뒤 고리에 {0}하세요.' : '오른바늘로 앞 고리에 {0}하세요.',
            tr(purl ? '안뜨기' : '겉뜨기'),
          )}
        </p>
      </div>
      <p>{tr('두 방법 모두 1코 늘어요. p가 붙으면 같은 고리를 안뜨기하세요.')}</p>
      <div className="stitchNames">
        <b>
          {initial.code}
          {purl ? 'p' : ''}
        </b>{' '}
        {names(initial.name)}
      </div>
      <Tutorial code={initial.code + (purl ? 'p' : '')} name={initial.name} />
    </>
  )
}

function Glyph({ stitch }: { stitch: Stitch }) {
  return (
    <span aria-hidden className={'stitchGlyph ' + stitch.code}>
      {stitch.code === 'K' ? (
        <>
          <i />
          <i>│</i>
        </>
      ) : stitch.code === 'NS' ? (
        <i />
      ) : (
        <i>{stitch.symbol}</i>
      )}
    </span>
  )
}

function Explain({ stitch, region, query }: { stitch: Stitch; region?: Region; query: string }) {
  // A typed abbreviation is a literal instruction, even on a wrong-side row.
  const [pin, setPin] = useState<boolean | undefined>(() => {
    const term = query.trim().toLowerCase()
    if (!term) return
    if (term === stitch.code.toLowerCase() || term === stitch.rs[0].toLowerCase()) return false
    if (term === stitch.ws[0].toLowerCase()) return true
  })
  const known = region?.mode === 5 && !!region.face
  const actualWS = !!(known && region.face !== 3 && (region.done + region.face) % 2 === 0)
  const ws = pin ?? actualWS
  const [code, step] = ws ? stitch.ws : stitch.rs
  return (
    <>
      <div className="stitchIntro">
        <Glyph stitch={stitch} />
        <div>
          <b>{tr(stitch.name)}</b>
          <small>{names(stitch.name)}</small>
        </div>
        <strong>
          {stitch.delta === 0 ? tr('코 수 유지') : tr('{0}코', stitch.delta > 0 ? '+1' : '−1')}
        </strong>
      </div>
      {stitch.code === 'K' && <p>{tr('빈칸이 세로줄과 같다는 범례라면 빈칸도 한 코 떠요.')}</p>}
      {stitch.code === 'NS' && <p>{tr('회색 칸이 코 없음인지 배색인지 원본 범례를 확인하세요.')}</p>}
      <div className="stitchTabs">
        {[false, true].map((side) => (
          <button
            key={String(side)}
            aria-pressed={ws === side}
            onClick={() => setPin(known && actualWS === side ? undefined : side)}
          >
            {tr(side ? '안면 WS' : '겉면 RS')}
            {known && side === actualWS && <small>{tr('현재 단')}</small>}
          </button>
        ))}
      </div>
      <div className="stitchHow">
        {code && (
          <b>
            {code}
            {code === 'K' || code === 'P' ? ' · ' + tr(code === 'K' ? '겉뜨기' : '안뜨기') : ''}
          </b>
        )}
        <p>{tr(step)}</p>
      </div>
      <small>{tr('겉면에서 본 차트 기준이에요. 글 도안은 적힌 약어대로 떠 주세요.')}</small>
      {code && (
        <Tutorial
          code={code}
          name={code === 'K' ? '겉뜨기' : code === 'P' ? '안뜨기' : ws ? '' : stitch.name}
        />
      )}
    </>
  )
}

type Location = { x: number; y: number }
function place(panel: HTMLElement, pos?: Location) {
  const gap = 10
  const viewport = window.visualViewport
  const x = viewport?.offsetLeft ?? 0,
    y = viewport?.offsetTop ?? 0
  const width = viewport?.width ?? window.innerWidth,
    height = viewport?.height ?? window.innerHeight
  const meter = document.querySelector('.meter')?.getBoundingClientRect()
  const row = document.querySelector('.page > .rowBand')?.getBoundingClientRect()
  const desktop = window.innerWidth > 885
  const available = desktop && meter ? height - meter.bottom - 2 * gap : 0
  const dock = !pos && available >= 275
  // Prefer the space above the current row on phones so the counter remains usable.
  const up = row ? row.top - y - 2 * gap : 0
  const down = row ? height + y - row.bottom - 2 * gap : 0
  const above = !row || up >= Math.min(320, height * 0.42) || up >= down
  const space = row ? Math.max(220, above ? up : down) : height * 0.58
  const autoHeight = dock ? available : Math.min(height * 0.6, space)
  const maxHeight = Math.min(
    510,
    height - 2 * gap,
    pos ? parseFloat(panel.style.maxHeight) || autoHeight : autoHeight,
  )
  panel.style.maxHeight = maxHeight + 'px'
  panel.dataset.compact = String(maxHeight < 450)
  const w = panel.offsetWidth,
    h = panel.offsetHeight
  const initialX = desktop && meter ? meter.x + (meter.width - w) / 2 : x + (width - w) / 2
  const initialY = dock ? meter!.bottom + gap : above ? y + gap : y + height - h - gap
  panel.style.left = clamp(pos?.x ?? initialX, x + gap, Math.max(x + gap, x + width - w - gap)) + 'px'
  panel.style.top = clamp(pos?.y ?? initialY, y + gap, Math.max(y + gap, y + height - h - gap)) + 'px'
}

export function StitchGuide({ region, close }: { region?: Region; close: () => void }) {
  const panel = useRef<HTMLDivElement>(null)
  const content = useRef<HTMLDivElement>(null)
  const pos = useRef<Location | undefined>(undefined)
  const drag = useRef<{ id: number; x: number; y: number } | null>(null)
  const [query, search] = useState('')
  const [saved, save] = useState(readStars)
  const [only, filter] = useState(false)
  const [selected, select] = useState<Stitch | Increase>()
  const [collapsed, fold] = useState(false)
  const [temporary, warn] = useState(false)
  const previous = useRef(0)
  const purlFirst = /m1[lr]p/i.test(query.trim())
  const visible = (s: Stitch | Increase) => (!only || saved.includes(s.code)) && matches(s, query)
  const pair = increases.filter(visible)
  const rows = chartStitches.filter(visible)
  function favorite(item: Stitch | Increase) {
    const starred = saved.includes(item.code)
    const label = tr(starred ? '즐겨찾기 해제' : '즐겨찾기 추가') + ' · ' + item.code
    return (
      <Icon
        icon={Star}
        label={label}
        aria-pressed={starred}
        className="stitchStar"
        onClick={() => {
          const next = starred ? saved.filter((code) => code !== item.code) : [...saved, item.code]
          save(next)
          try {
            localStorage.setItem(starKey, JSON.stringify(next))
          } catch {
            warn(true)
          }
        }}
      />
    )
  }
  function detail(item: Stitch | Increase) {
    previous.current = content.current?.scrollTop ?? 0
    select(item)
  }
  useLayoutEffect(() => {
    if (content.current) content.current.scrollTop = selected ? 0 : previous.current
    panel.current?.focus({ preventScroll: true })
  }, [selected])
  useLayoutEffect(() => {
    const el = panel.current!
    const update = () => place(el, pos.current)
    update()
    const observer = new ResizeObserver(update)
    observer.observe(el)
    window.addEventListener('resize', update)
    window.visualViewport?.addEventListener('resize', update)
    window.visualViewport?.addEventListener('scroll', update)
    return () => {
      observer.disconnect()
      window.removeEventListener('resize', update)
      window.visualViewport?.removeEventListener('resize', update)
      window.visualViewport?.removeEventListener('scroll', update)
    }
  }, [region?.done, collapsed, selected])
  useEffect(() => {
    const escape = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.isComposing || document.querySelector('dialog[open]')) return
      e.stopImmediatePropagation()
      if (selected && !collapsed) select(undefined)
      else close()
    }
    window.addEventListener('keydown', escape, true)
    return () => window.removeEventListener('keydown', escape, true)
  }, [selected, collapsed, close])
  function move(x: number, y: number) {
    const el = panel.current!
    place(el, { x, y })
    pos.current = { x: el.offsetLeft, y: el.offsetTop }
  }
  function start(e: PointerEvent<HTMLDivElement>) {
    if (e.button !== 0 || drag.current) return
    const rect = panel.current!.getBoundingClientRect()
    e.currentTarget.setPointerCapture(e.pointerId)
    drag.current = { id: e.pointerId, x: e.clientX - rect.x, y: e.clientY - rect.y }
  }
  return (
    <div
      className="stitchGuide"
      role="dialog"
      aria-label={tr('기호 사전')}
      ref={panel}
      tabIndex={-1}
      data-folded={collapsed}
      onKeyDown={(e) => e.stopPropagation()}
    >
      <div className="stitchHead">
        {selected && !collapsed && (
          <Icon icon={ArrowLeft} label={tr('기호 목록')} onClick={() => select(undefined)} />
        )}
        <div
          className="stitchHandle"
          onPointerDown={start}
          onLostPointerCapture={() => {
            drag.current = null
          }}
          onPointerMove={(e) => {
            const d = drag.current
            if (d?.id === e.pointerId) move(e.clientX - d.x, e.clientY - d.y)
          }}
          role="group"
          tabIndex={0}
          aria-label={tr('기호 사전 이동')}
          onKeyDown={(e) => {
            const dx = Number(e.key === 'ArrowRight') - Number(e.key === 'ArrowLeft')
            const dy = Number(e.key === 'ArrowDown') - Number(e.key === 'ArrowUp')
            if (dx || dy) {
              e.preventDefault()
              move(panel.current!.offsetLeft + dx * 20, panel.current!.offsetTop + dy * 20)
            }
          }}
        >
          {!selected && <BookOpen size={17} />}
          <b>{selected ? selected.code : tr('기호 사전')}</b>
          <GripHorizontal size={16} />
        </div>
        {selected && !collapsed && favorite(selected)}
        <Icon
          icon={collapsed ? ChevronDown : ChevronUp}
          label={tr(collapsed ? '사전 펼치기' : '사전 접기')}
          onClick={() => fold(!collapsed)}
        />
        <Icon icon={X} label={tr('기호 사전 닫기')} onClick={close} />
      </div>
      {!selected && (
        <div className="stitchSearch">
          <label>
            <Search size={16} />
            <input
              type="search"
              aria-label={tr('기호·약어 검색')}
              placeholder={tr('기호·약어 검색')}
              value={query}
              onChange={(e) => search(e.target.value)}
            />
          </label>
          <Icon
            icon={Star}
            className="stitchStar"
            label={tr('즐겨찾기만 보기')}
            aria-pressed={only}
            onClick={() => filter(!only)}
          />
        </div>
      )}
      {temporary && !collapsed && <small>{tr('이 기기에서 선택을 기억할 수 없어요.')}</small>}
      <div className="stitchContent" ref={content}>
        {selected ? (
          'pick' in selected ? (
            <Compare initial={selected} purlFirst={purlFirst} choose={select} />
          ) : (
            <Explain stitch={selected} region={region} query={query} />
          )
        ) : (
          <>
            {!!pair.length && (
              <>
                <b className="liftTitle">{tr('가로실로 1코 늘리기')}</b>
                <div className="liftCards">
                  {pair.map((s) => (
                    <div key={s.code}>
                      <button
                        onClick={() => detail(s)}
                        aria-label={s.code + (purlFirst ? 'p' : '') + ' · ' + tr(s.name)}
                      >
                        <b>
                          {s.code === 'M1L' ? '↖' : '↗'} {s.code}
                          {purlFirst ? 'p' : ''}
                        </b>
                        <span>{tr(s.pick)}</span>
                        <small>{tr(purlFirst ? s.purl : s.knit)}</small>
                      </button>
                      {favorite(s)}
                    </div>
                  ))}
                </div>
              </>
            )}
            {!!rows.length && <small>{tr('도안마다 기호가 달라요. 원본 범례를 먼저 확인하세요.')}</small>}
            {rows.map((s) => (
              <div key={s.code} className="stitchRow">
                <button onClick={() => detail(s)}>
                  <Glyph stitch={s} />
                  <span>{tr(s.name)}</span>
                  <small>{s.code}</small>
                  <ChevronRight size={14} />
                </button>
                {favorite(s)}
              </div>
            ))}
            {!pair.length && !rows.length && (
              <p>
                {tr(only && !query ? '별을 눌러 자주 쓰는 기호를 모아 보세요.' : '검색 결과가 없어요.')}
              </p>
            )}
          </>
        )}
      </div>
    </div>
  )
}
