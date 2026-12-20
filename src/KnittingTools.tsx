import { useState } from 'react'
import {
  ArrowLeft,
  ArrowLeftRight,
  ChevronRight,
  ExternalLink,
  BriefcaseBusiness,
  ContactRound,
  BookOpen,
  Ruler,
  BetweenHorizontalStart,
} from 'lucide-react'
import { tr, language } from './i18n'
import { decimal, type Gauge } from './gauge'
import { GaugeForm } from './GaugeControls'
import { convert, distribute, unitPairs } from './knittingMath'
import { Modal } from './ui'
import './knittingTools.css'

export const tools = [
  { id: 'gauge', title: '게이지 계산기', description: '게이지로 필요한 코 수와 단수 계산', icon: Ruler },
  {
    id: 'shaping',
    title: '코 늘림·줄임 계산기',
    description: '한 단에 고르게 늘리거나 줄일 위치 계산',
    icon: BetweenHorizontalStart,
  },
  {
    id: 'units',
    title: '단위 변환기',
    description: 'cm ↔ in · m ↔ yd · g ↔ oz · g ↔ lb',
    icon: ArrowLeftRight,
  },
] as const
type ToolId = (typeof tools)[number]['id']
const integer = (raw: string) => (/^\d+$/.test(raw) ? Number(raw) : NaN)

function Shaping() {
  const [from, setFrom] = useState(''),
    [to, setTo] = useState(''),
    [edge, setEdge] = useState('')
  const result = from && to ? distribute(integer(from), integer(to), integer(edge || '0')) : undefined
  const [limit, setLimit] = useState(12)
  const action = typeof result === 'object' && result.increase ? tr('1코 늘리기') : tr('2코 모아뜨기')
  return (
    <div className="shapeForm">
      <div className="fields">
        <label>
          {tr('현재 코 수')}
          <input
            inputMode="numeric"
            maxLength={5}
            value={from}
            onChange={(e) => setFrom(e.target.value)}
            placeholder="100"
          />
        </label>
        <label>
          {tr('목표 코 수')}
          <input
            inputMode="numeric"
            maxLength={5}
            value={to}
            onChange={(e) => setTo(e.target.value)}
            placeholder="110"
          />
        </label>
      </div>
      <label>
        {tr('한쪽 가장자리 코 수')}
        <input
          inputMode="numeric"
          maxLength={5}
          placeholder="0"
          value={edge}
          onChange={(e) => setEdge(e.target.value)}
        />
      </label>
      <small>{tr('양쪽에서 같은 수만큼 남기고 가운데에만 배치해요.')}</small>
      {typeof result === 'string' && (
        <p role="status" className="info">
          {tr(
            result === 'same'
              ? '코 수를 바꾸지 않고 그대로 뜨세요.'
              : result === 'invalid'
                ? '코 수는 1~99,999 사이의 정수로 입력하세요.'
                : '한 단에 배치할 수 없어요. 가장자리 코 수를 줄이거나 여러 단으로 나눠 주세요.',
          )}
        </p>
      )}
      {result && typeof result === 'object' && (
        <>
          <div className="gaugeResult" role="status">
            <strong>{tr(result.increase ? '{0}코 늘림' : '{0}코 줄임', result.changes)}</strong>
            <span>
              {from} → {to}
              {tr('코')}
            </span>
          </div>
          <div className="shapePlan">
            {result.edge > 0 && <span>{tr('가장자리 {0}코 뜨기', result.edge)}</span>}
            <div className="shapeRepeat">
              <b>{tr('아래 순서를 총 {0}회', result.repeats)}</b>
              {result.groups.slice(0, limit).map((step, i) => (
                <div className="shapeStep" key={i}>
                  <span>
                    {step.plain > 0 && tr('{0}코 뜨기', step.plain) + ' → '}
                    {action}
                  </span>
                  {step.times > 1 && <b>× {step.times}</b>}
                </div>
              ))}
              {limit < result.groups.length ? (
                <button className="link" onClick={() => setLimit((n) => n + 24)}>
                  {tr('다음 순서 더 보기')}
                </button>
              ) : (
                result.tail > 0 && <div className="shapeStep">{tr('{0}코 뜨기', result.tail)}</div>
              )}
            </div>
            {result.edge > 0 && limit >= result.groups.length && (
              <span>{tr('가장자리 {0}코 뜨기', result.edge)}</span>
            )}
          </div>
          <small>
            {tr(
              result.increase
                ? '코 사이에서 1코씩 늘리는 방식이에요.'
                : '2코를 함께 떠서 1코씩 줄이는 방식이에요.',
            )}
          </small>
        </>
      )}
    </div>
  )
}
function Units() {
  const [index, setIndex] = useState(0)
  const [value, setValue] = useState(''),
    [reverse, setReverse] = useState(false)
  const [a, b, factor] = unitPairs[index]
  const n = decimal(value)
  const calculated = n === undefined ? undefined : convert(n, index, reverse)
  const invalid = calculated !== undefined && !Number.isFinite(calculated)
  const output =
    calculated === undefined || invalid
      ? ''
      : calculated.toLocaleString(language(), { maximumSignificantDigits: 9, useGrouping: false })
  function input(unit: string, right: boolean) {
    return (
      <label>
        {unit}
        <input
          inputMode="decimal"
          value={right === reverse ? value : output}
          placeholder="0"
          onFocus={(e) => e.target.select()}
          onChange={(e) => {
            setReverse(right)
            setValue(e.target.value)
          }}
        />
      </label>
    )
  }
  return (
    <div className="unitForm">
      <div className="unitChoices" role="group" aria-label={tr('변환 단위')}>
        {unitPairs.map(([left, right], i) => (
          <button
            key={right}
            aria-pressed={i === index}
            onClick={() => {
              if (index !== i) {
                setValue('')
                setReverse(false)
                setIndex(i)
              }
            }}
          >
            {left} ↔ {right}
          </button>
        ))}
      </div>
      <div className="fields">
        {input(a, false)}
        <ArrowLeftRight size={18} />
        {input(b, true)}
      </div>
      {invalid ? (
        <small role="alert">{tr('0 이상의 숫자를 입력하세요.')}</small>
      ) : (
        <p className="info">
          1 {b} = {factor.toLocaleString(language(), { maximumFractionDigits: 10 })} {a}
        </p>
      )}
      <small>{tr('어느 쪽에 입력해도 반대쪽 값이 계산돼요.')}</small>
    </div>
  )
}
export function Calculator({
  id,
  initial,
  save,
  close,
}: {
  id: ToolId
  initial?: Gauge
  save?: (value?: Gauge) => void
  close?: () => void
}) {
  if (id === 'gauge') return <GaugeForm initial={initial} save={save} close={close} />
  if (id === 'shaping') return <Shaping />
  return <Units />
}

export function ToolDialog({
  kit,
  symbols,
  initial,
  save,
  close,
}: {
  kit: () => void
  symbols: () => void
  initial?: Gauge
  save: (g?: Gauge) => void
  close: () => void
}) {
  const [active, select] = useState<(typeof tools)[number]>()
  return (
    <Modal key={active?.id ?? 'tools'} title={tr(active?.title ?? '뜨개 도구')} close={close}>
      {!active ? (
        <div className="toolChoices">
          <button onClick={kit} aria-label={tr('내 뜨개도구함')}>
            <i>
              <BriefcaseBusiness size={21} />
            </i>
            <span>
              <b>{tr('내 뜨개도구함')}</b>
              <small>{tr('실과 바늘 등록 · 사용한 작품 보기')}</small>
            </span>
            <ChevronRight size={17} />
          </button>
          <button onClick={symbols} aria-label={tr('기호 사전')}>
            <i>
              <BookOpen size={21} />
            </i>
            <span>
              <b>{tr('기호 사전')}</b>
              <small>{tr('대바늘 기호와 약어 · M1L과 M1R 비교')}</small>
            </span>
            <ChevronRight size={17} />
          </button>
          <a href="./tools/profile/" target="_blank" rel="noopener">
            <i>
              <ContactRound size={21} />
            </i>
            <span>
              <b>{tr('뜨개 프로필 만들기')}</b>
              <small>{tr('내 소개와 뜨개 기록을 한 장의 카드로')}</small>
            </span>
            <ExternalLink size={17} aria-label={tr('새 창에서 열기')} />
          </a>
          {tools.map((tool) => (
            <button key={tool.id} onClick={() => select(tool)} aria-label={tr(tool.title)}>
              <i>
                <tool.icon size={21} />
              </i>
              <span>
                <b>{tr(tool.title)}</b>
                <small>{tr(tool.description)}</small>
              </span>
              <ChevronRight size={17} />
            </button>
          ))}
        </div>
      ) : (
        <>
          <div className="toolNav">
            <button className="link" onClick={() => select(undefined)}>
              <ArrowLeft size={15} />
              {tr('뜨개 도구')}
            </button>
            <a href={'./tools/' + active.id + '/'} target="_blank" rel="noopener">
              {tr('새 창에서 열기')}
              <ExternalLink size={14} />
            </a>
          </div>
          <Calculator id={active.id} initial={initial} save={save} close={close} />
        </>
      )}
    </Modal>
  )
}
