import { ArrowLeft, ArrowRight, ArrowLeftRight, Check } from 'lucide-react'
import { useMemo } from 'react'
import { chartRowEstimate, tooDense } from './chartRows'
import { useCanvas } from './render'
import { chartDirection, acrossProgress, countAcross, validAcross, type Across } from './chart'
import { tr } from './i18n.ts'
import { current, type Region, type Book, type Point } from './model'
import { NumberField, type Edit } from './ui'
import './chart.css'

export function RowSuggestion({
  book,
  r,
  apply,
  selectionSize,
}: {
  selectionSize?: Point
  book: Book
  r: Region
  apply: (rows: number) => void
}) {
  const { canvas } = useCanvas(book, r.page, 'crop')
  const count = useMemo(
    () =>
      !r.chartEdges &&
      !r.chartCurves &&
      canvas &&
      chartRowEstimate(canvas, r.rect, r.chartCorners, book.kind === 'image'),
    [canvas, r.rect, r.chartCorners, r.chartEdges, r.chartCurves, book.kind],
  )
  if (r.chartCurves || r.chartEdges || !count || count === r.rows) return null
  if (!r.chartCorners && selectionSize && tooDense(count, selectionSize[1]))
    return (
      <small className="rowCaution">
        {tr('격자가 촘촘해요. 단수를 직접 입력하거나 확대해서 범위를 다시 지정하세요.')}
      </small>
    )
  return (
    <div className="rowSuggestion">
      <button type="button" onClick={() => apply(count)} aria-label={tr('{0}단으로 추정', count)}>
        <span>{tr('{0}단으로 추정', count)}</span>
        <b>
          {tr('적용')} <ArrowRight size={15} />
        </b>
      </button>
    </div>
  )
}

function directionLabel(r: Region) {
  return chartDirection(r) === 'rtl' ? tr('오른쪽에서 왼쪽으로') : tr('왼쪽에서 오른쪽으로')
}

export function ChartOptions({ r, change }: { r: Region; change: (data: Partial<Region>) => void }) {
  const a = r.across
  const update = (patch: Partial<Across>) => {
    if (a) change({ across: { ...a, ...patch } })
  }
  const first = chartDirection({ ...r, done: 0 })
  return (
    <div className="chartOptions">
      <div className="chartFlow">
        <small>
          {first ? (
            <>
              {tr('첫 단')} {first === 'rtl' ? '←' : '→'} ·{' '}
              {r.face === 3 ? tr('매단 같은 방향') : tr('단마다 방향 교대')}
            </>
          ) : (
            tr('표시 안 함')
          )}
        </small>
        <button
          type="button"
          className="soft"
          disabled={!first}
          aria-pressed={!!r.reverseChart}
          onClick={() => change({ reverseChart: !r.reverseChart })}
        >
          <ArrowLeftRight size={15} />
          {tr('방향 반전')}
        </button>
      </div>
      <label className="acrossToggle">
        <input
          type="checkbox"
          checked={!!a}
          disabled={!!r.path}
          onChange={(e) =>
            change(
              e.target.checked
                ? { across: { stitches: 8, repeats: 1, single: false }, face: r.face || 1 }
                : { across: undefined },
            )
          }
        />
        {tr('가로 무늬 반복')}
      </label>
      {a && (
        <>
          <div className="fields">
            <NumberField
              label={tr('한 무늬 코 수')}
              n={a.stitches}
              change={(stitches) => update({ stitches })}
            />
            <NumberField
              label={tr('한 단 반복 횟수')}
              n={a.repeats}
              change={(repeats) => update({ repeats })}
            />
          </div>
          {validAcross(a) && (
            <strong>
              {tr('{0}코 × {1}회 = 한 단 {2}코', a.stitches, a.repeats, a.stitches * a.repeats)}
            </strong>
          )}
          {a.span && (
            <button type="button" className="soft" onClick={() => update({ span: undefined })}>
              {tr('차트 전체 너비로 재설정')}
            </button>
          )}
          <label>
            {tr('선택한 차트에 보이는 범위')}
            <select
              value={a.single ? 'one' : 'all'}
              onChange={(e) => update({ single: e.target.value === 'one', span: undefined })}
            >
              <option value="all">{tr('한 단의 모든 무늬')}</option>
              <option value="one">{tr('반복할 한 무늬만')}</option>
            </select>
          </label>
          <small>
            {a.single ? tr('같은 칸으로 돌아와 반복해요.') : tr('선택한 너비를 반복 횟수만큼 나눠요.')}{' '}
            {tr('가로 카운트는 바늘의 코 수와 별개예요.')}
          </small>
        </>
      )}
    </div>
  )
}

export function ChartArrow({ r }: { r: Region }) {
  const dir = chartDirection(r)
  if (!dir) return null
  const Arrow = dir === 'rtl' ? ArrowLeft : ArrowRight
  return (
    <span
      className="chartArrow"
      data-direction={dir}
      role="img"
      aria-label={directionLabel(r)}
      title={directionLabel(r)}
    >
      <Arrow size={18} strokeWidth={2.7} />
    </span>
  )
}

export function AcrossControls({ r, edit, locked }: { r: Region; edit: Edit; locked: boolean }) {
  const p = acrossProgress(r),
    a = r.across
  if (!p || !a) return null
  const button = (step: 1 | -1, byRepeat: boolean) => {
    const amount = byRepeat ? a.stitches : 1
    const label = byRepeat
      ? step === 1
        ? tr('한 무늬 더하기')
        : tr('한 무늬 빼기')
      : step === 1
        ? tr('한 코 더하기')
        : tr('한 코 빼기')
    return (
      <button
        type="button"
        aria-label={label}
        title={label}
        disabled={locked || (step === 1 ? p.done + amount > p.total : p.done < amount)}
        onClick={() => edit((b) => countAcross(current(b)!, step, byRepeat))}
      >
        {step === 1 ? '+' : '−'}
        {amount}
      </button>
    )
  }
  return (
    <div className="across" role="group" aria-label={tr('가로 무늬 반복')}>
      <div className="acrossStatus" aria-live="polite" aria-atomic="true">
        <b>
          {p.finished && <Check size={14} />}
          {tr('무늬 {0}/{1}', p.repeat + 1, a.repeats)}
        </b>
        <small>{tr('{0}/{1}코 완료', p.done, p.total)}</small>
      </div>
      <div className="acrossActions">
        {a.stitches > 1 && button(-1, true)}
        {button(-1, false)}
        {button(1, false)}
        {a.stitches > 1 && button(1, true)}
      </div>
    </div>
  )
}

export function AcrossBand({ r }: { r: Region }) {
  const p = acrossProgress(r)
  const aSpan = r.across?.span
  if (!p) return null
  return (
    <div className="acrossBand" aria-hidden="true">
      {p.finished ? (
        <i
          className="acrossFinished"
          style={aSpan ? { left: p.left * 100 + '%', width: p.width * 100 + '%' } : undefined}
        />
      ) : (
        <>
          <i className="acrossMotif" style={{ left: p.left * 100 + '%', width: p.width * 100 + '%' }} />
          <i className="acrossCell" style={{ left: p.x * 100 + '%', width: p.cell * 100 + '%' }} />
        </>
      )}
    </div>
  )
}
