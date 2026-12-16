import { useState } from 'react'
import { Ruler } from 'lucide-react'
import { language, tr } from './i18n'
import { countFor, decimal, lengthEstimate, positive, validGauge, type Gauge } from './gauge'
import type { Region } from './model'
import './gauge.css'

function format(value: number, digits = 1) {
  return value.toLocaleString(language(), { maximumFractionDigits: digits, useGrouping: false })
}
function Field({
  label,
  value,
  set,
  placeholder,
}: {
  label: string
  value: string
  set: (value: string) => void
  placeholder?: string
}) {
  return (
    <label>
      {label}
      <input
        type="text"
        inputMode="decimal"
        value={value}
        placeholder={placeholder ?? tr('선택')}
        onChange={(e) => set(e.target.value)}
      />
    </label>
  )
}
export function GaugeForm({
  initial,
  save,
  close,
  draft,
}: {
  initial?: Gauge
  save?: (g?: Gauge) => void
  close?: () => void
  draft?: boolean
}) {
  const [stitches, setStitches] = useState(String(initial?.stitches ?? ''))
  const [rows, setRows] = useState(String(initial?.rows ?? ''))
  const [width, setWidth] = useState(String(initial?.widthCm ?? 10))
  const [height, setHeight] = useState(String(initial?.heightCm ?? 10))
  const [targetWidth, setTargetWidth] = useState('')
  const [targetHeight, setTargetHeight] = useState('')
  const g: Gauge = {
    widthCm: decimal(width) ?? (stitches.trim() ? NaN : 10),
    heightCm: decimal(height) ?? (rows.trim() ? NaN : 10),
    stitches: decimal(stitches),
    rows: decimal(rows),
  }
  const empty = g.stitches === undefined && g.rows === undefined
  const valid = validGauge(g)
  const x = decimal(targetWidth),
    y = decimal(targetHeight)
  const cols = valid && g.stitches && positive(x) ? countFor(x, g.stitches / g.widthCm) : undefined
  const lines = valid && g.rows && positive(y) ? countFor(y, g.rows / g.heightCm) : undefined
  const badTarget =
    (g.stitches !== undefined && x !== undefined && cols === undefined) ||
    (g.rows !== undefined && y !== undefined && lines === undefined)
  return (
    <form
      className="gaugeForm"
      onSubmit={(event) => {
        event.preventDefault()
        if (valid || (empty && initial)) save?.(empty ? undefined : g)
      }}
    >
      <div className="gaugeSection">
        <b>{tr('내가 뜬 게이지')}</b>
        <small>{tr('잰 구간의 코 수와 단수를 적으세요. 한쪽만 입력해도 돼요.')}</small>
        <div className="fields">
          <Field label={tr('가로 코 수')} value={stitches} set={setStitches} />
          <Field label={tr('세로 단수')} value={rows} set={setRows} />
        </div>
        <div className="fields">
          <Field label={tr('잰 너비 (cm)')} value={width} set={setWidth} />
          <Field label={tr('잰 길이 (cm)')} value={height} set={setHeight} />
        </div>
        {!empty && !valid && (
          <small role="alert" className="danger">
            {tr('게이지와 잰 길이는 0보다 큰 숫자로 입력하세요.')}
          </small>
        )}
        {valid && (
          <div className="gaugeResult">
            <Ruler size={17} />
            <span>10 cm</span>
            <strong>
              {[
                g.stitches && format((g.stitches / g.widthCm) * 10, 2) + tr('코'),
                g.rows && format((g.rows / g.heightCm) * 10, 2) + tr('단'),
              ]
                .filter(Boolean)
                .join(' · ')}
            </strong>
          </div>
        )}
      </div>
      {valid && (
        <div className="gaugeSection">
          <b>{tr('필요한 코와 단 계산')}</b>
          <div className="fields">
            {g.stitches !== undefined && (
              <Field label={tr('목표 너비 (cm)')} value={targetWidth} set={setTargetWidth} />
            )}
            {g.rows !== undefined && (
              <Field label={tr('목표 길이 (cm)')} value={targetHeight} set={setTargetHeight} />
            )}
          </div>
          {badTarget && (
            <small role="alert" className="danger">
              {tr('목표 치수를 확인해 주세요.')}
            </small>
          )}
          {(cols || lines) && (
            <output className="gaugeResult">
              {cols && <strong>{cols + tr('코')}</strong>}
              {lines && <strong>{lines + tr('단')}</strong>}
            </output>
          )}
          <small>{tr('소수점 이하는 올림해요. 무늬 반복과 가장자리 코는 따로 확인하세요.')}</small>
        </div>
      )}
      {save && (
        <>
          <small>
            {draft
              ? tr('작품 정보를 저장하면 길이 도달 구간에 기본으로 적용돼요.')
              : tr(
                  '게이지만 이 작품에 저장해요. 길이 도달 구간에 기본으로 적용되며 구간별로 바꿀 수 있어요.',
                )}
          </small>
          <div className="gaugeButtons">
            <button type="button" onClick={close}>
              {tr('취소')}
            </button>
            <button className="primary" disabled={empty ? !initial : !valid}>
              {initial && empty ? tr('게이지 지우기') : draft ? tr('적용') : tr('현재 작품에 적용')}
            </button>
          </div>
        </>
      )}
    </form>
  )
}

export function LengthFields({
  gauge,
  r,
  rowText,
  setRowText,
  start,
  setStart,
}: {
  gauge?: Gauge
  r: Region
  rowText?: string
  setRowText: (text?: string) => void
  start: string
  setStart: (v: string) => void
}) {
  const base = gauge?.rows ? format((gauge.rows / gauge.heightCm) * 10, 2) : undefined
  const estimate = lengthEstimate(r, gauge)
  return (
    <div className="gaugeSection">
      <div className="fields">
        <Field
          label={tr('10cm당 단수')}
          value={rowText ?? base ?? ''}
          set={setRowText}
          placeholder={tr('선택')}
        />
        <Field label={tr('시작 길이 (cm)')} value={start} set={setStart} placeholder="0" />
      </div>
      {base &&
        (rowText === undefined ? (
          <small>{tr('작품 게이지 사용 중')}</small>
        ) : (
          <button className="link" type="button" onClick={() => setRowText(undefined)}>
            {tr('작품 게이지 사용 · 10cm당 {0}단', base)}
          </button>
        ))}
      <small>{tr('밑단부터 잰다면 이 구간을 시작할 때의 길이를 적으세요.')}</small>
      {estimate?.total !== undefined && (
        <div className="gaugeResult" role="status">
          <strong>{tr('예상 {0}단', estimate.total)}</strong>
          <span>{estimate.left === 0 ? tr('길이를 재 보세요') : tr('약 {0}단 남음', estimate.left!)}</span>
        </div>
      )}
    </div>
  )
}

export function LengthProgress({ r, gauge }: { r: Region; gauge?: Gauge }) {
  const estimate = lengthEstimate(r, gauge)
  if (!estimate) return null
  const { cm, total, left } = estimate
  return (
    <div className="gaugeProgress" data-reached={left === 0 || undefined}>
      <div>
        <b>{tr('약 {0}cm', format(cm))}</b>
        {left !== undefined && (
          <span>{left === 0 ? tr('길이를 재 보세요') : tr('약 {0}단 남음', left)}</span>
        )}
      </div>
      {total !== undefined && (
        <div className="gaugeTrack">
          <i style={{ width: Math.min(100, (100 * r.done) / total) + '%' }} />
        </div>
      )}
    </div>
  )
}
