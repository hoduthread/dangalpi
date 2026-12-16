import { useRef, useState } from 'react'
import { ChevronRight, Plus, Spool, Trash2, PencilRuler } from 'lucide-react'
import { tr, language } from './i18n'
import type { Book } from './model'
import type { Gauge } from './gauge'
import { GaugeForm } from './GaugeControls'
import { SizeLabel, PatternSizeDialog } from './PatternSizeDialog'
import { Icon, Modal } from './ui'
import { KitDialog } from './KitDialog'
import { fromYarn, fromNeedle, yarnForBook, needleForBook, type KitItem } from './kit'
import { readAmount, totals, units, type Yarn, type YarnUnit, type Needle } from './materials'
import './projectInfo.css'

const number = (n: number) => n.toLocaleString(language(), { maximumFractionDigits: 2 })
const unitLabel = (unit: YarnUnit) => (unit === 'ball' ? tr('볼') : unit)
function formatAmount(unit: YarnUnit, amount: number) {
  if (unit === 'ball' && amount === 1) return tr('1볼')
  return (
    number(amount) +
    (unit === 'ball' && ['ko', 'ja', 'zh-Hans'].includes(language()) ? '' : ' ') +
    unitLabel(unit)
  )
}
export function gaugeSummary(g: Gauge) {
  return [
    '10 cm',
    g.stitches && number((g.stitches * 10) / g.widthCm) + tr('코'),
    g.rows && number((g.rows * 10) / g.heightCm) + tr('단'),
  ]
    .filter(Boolean)
    .join(' · ')
}
type YarnInput = Omit<Yarn, 'amount'> & { amount: string; register?: boolean }
type NeedleInput = Needle & { register?: boolean }
const blankYarn = (): YarnInput => ({ name: '', color: '', amount: '', unit: 'g' })
const blankNeedle = (): Needle => ({ size: '', use: '' })

// Nested forms edit a local draft so cancelling never changes highlighting or row estimates.
export function ProjectInfo({
  book,
  saveProject,
  close,
}: {
  book: Book
  saveProject: (change: (b: Book) => void, kit: KitItem[]) => Promise<void>
  close: () => void
}) {
  const [panel, show] = useState<'size' | 'gauge' | 'yarn' | 'needle'>()
  const [busy, wait] = useState(false)
  const [error, fail] = useState('')
  const [gauge, setGauge] = useState(book.gauge)
  const [size, setSize] = useState(book.sizeChoice)
  const [yarns, setYarns] = useState<YarnInput[]>(() =>
    book.materials?.yarns.length
      ? book.materials.yarns.map((y) => ({ ...y, amount: String(y.amount ?? '') }))
      : [blankYarn()],
  )
  const [needles, setNeedles] = useState<NeedleInput[]>(() =>
    book.materials?.needles.length ? book.materials.needles : [blankNeedle()],
  )
  const added = useRef<'yarn' | 'needle' | null>(null)
  function focusAdded(input: HTMLInputElement | null, kind: 'yarn' | 'needle') {
    if (!input || added.current !== kind) return
    added.current = null
    input.focus({ preventScroll: true })
    input.closest('.materialLine')?.scrollIntoView({ block: 'nearest' })
  }
  const back = () => show(undefined)
  const filledYarns = yarns.filter((y) => y.name || y.color || y.amount || y.kitId)
  const filledNeedles = needles.filter((n) => n.brand || n.size || n.use || n.kitId)
  if (panel === 'yarn' || panel === 'needle')
    return (
      <KitDialog
        pick={panel}
        close={back}
        capacity={100 - (panel === 'yarn' ? filledYarns : filledNeedles).length}
        choose={(item, sizes) => {
          if (item.kind === 'yarn') setYarns([...filledYarns, { ...yarnForBook(item), amount: '' }])
          else setNeedles([...filledNeedles, ...sizes.map((size) => needleForBook(item, size))])
          back()
        }}
      />
    )
  if (panel === 'size')
    return (
      <PatternSizeDialog
        draft
        book={{ ...book, sizeChoice: size }}
        close={back}
        save={(_, choice) => {
          setSize(choice)
          back()
        }}
      />
    )
  if (panel === 'gauge')
    return (
      <Modal title={tr('작품 게이지')} close={back}>
        <GaugeForm
          draft
          initial={gauge}
          close={back}
          save={(g) => {
            setGauge(g)
            back()
          }}
        />
      </Modal>
    )

  const cleanYarns = yarns.map((y) => ({
    kitId: y.kitId,
    name: y.name.trim(),
    color: y.color.trim(),
    unit: y.unit,
    amount: readAmount(y.amount),
  }))
  const invalid = cleanYarns.some((y) => Number.isNaN(y.amount))
  const sum = totals(cleanYarns)
  async function save() {
    if (invalid || busy) return
    const kit: KitItem[] = []
    const cleanNeedles = needles.map((n) => ({
      kitId: n.kitId,
      model: n.model,
      size: n.size.trim(),
      use: n.use.trim(),
      brand: n.brand?.trim() || undefined,
    }))
    for (const [i, y] of cleanYarns.entries())
      if (yarns[i].register && y.name && !y.kitId) {
        const item = fromYarn(y)
        kit.push(item)
        y.kitId = item.id
      }
    for (const [i, n] of cleanNeedles.entries())
      if (needles[i].register && n.brand && n.size && !n.kitId) {
        const item = fromNeedle(n)
        kit.push(item)
        n.kitId = item.id
      }
    const materials = {
      yarns: cleanYarns.filter((y) => y.name || y.color || y.amount !== undefined),
      needles: cleanNeedles.filter((n) => n.size || n.use || n.brand || n.model),
    }
    wait(true)
    try {
      await saveProject((b) => {
        if (materials.yarns.length || materials.needles.length) b.materials = materials
        else delete b.materials
        if (size) b.sizeChoice = size
        else delete b.sizeChoice
        if (gauge) b.gauge = gauge
        else delete b.gauge
      }, kit)
      close()
    } catch {
      wait(false)
      fail(tr('저장 실패 · 기기 공간을 확인하고 백업하세요.'))
    }
  }
  return (
    <Modal
      title={tr('작품 정보')}
      close={() => {
        if (!busy) close()
      }}
      wide
    >
      <form
        inert={busy}
        className="projectInfo"
        onSubmit={(e) => {
          e.preventDefault()
          void save()
        }}
      >
        <b className="projectTitle">{book.title}</b>
        <div className="projectFit">
          <button type="button" aria-label={tr('내 사이즈')} onClick={() => show('size')}>
            <small>{tr('내 사이즈')}</small>
            <strong>{size ? <SizeLabel choice={size} /> : tr('선택')}</strong>
            <ChevronRight size={16} />
          </button>
          <button type="button" aria-label={tr('작품 게이지')} onClick={() => show('gauge')}>
            <small>{tr('작품 게이지')}</small>
            <strong>{gauge ? gaugeSummary(gauge) : tr('직접 입력')}</strong>
            <ChevronRight size={16} />
          </button>
        </div>
        <section>
          <div className="spread kitLinks">
            <h3>
              <Spool />
              {tr('사용한 실')}
            </h3>
            <button
              type="button"
              className="link"
              disabled={filledYarns.length >= 100}
              onClick={() => show('yarn')}
            >
              {tr('실 보관함')}
            </button>
            <button
              type="button"
              className="link"
              disabled={yarns.length >= 100}
              onClick={() => {
                added.current = 'yarn'
                setYarns([...yarns, blankYarn()])
              }}
            >
              <Plus size={16} />
              {tr('실 추가')}
            </button>
          </div>
          {yarns.map((y, i) => {
            const change = (patch: Partial<YarnInput>) =>
              setYarns(yarns.map((v, j) => (i === j ? { ...v, ...patch } : v)))
            return (
              <div className="materialLine yarnLine" role="group" aria-label={tr('실 {0}', i + 1)} key={i}>
                <label>
                  {tr('실 이름')}
                  <input
                    ref={i === yarns.length - 1 ? (el) => focusAdded(el, 'yarn') : undefined}
                    maxLength={120}
                    placeholder={tr('브랜드 · 제품명')}
                    value={y.name}
                    onChange={(e) => change({ name: e.target.value })}
                  />
                </label>
                <label>
                  {tr('색상 · 로트')}
                  <input
                    maxLength={120}
                    placeholder="01 / A2"
                    value={y.color}
                    onChange={(e) => change({ color: e.target.value })}
                  />
                </label>
                <label>
                  {tr('사용량')}
                  <input
                    maxLength={12}
                    inputMode="decimal"
                    placeholder="0"
                    value={y.amount}
                    aria-invalid={Number.isNaN(cleanYarns[i].amount)}
                    onChange={(e) => change({ amount: e.target.value })}
                  />
                </label>
                <label>
                  {tr('단위')}
                  <select value={y.unit} onChange={(e) => change({ unit: e.target.value as YarnUnit })}>
                    {units.map((u) => (
                      <option value={u} key={u}>
                        {unitLabel(u)}
                      </option>
                    ))}
                  </select>
                </label>
                <Icon
                  label={tr('실 {0} 삭제', i + 1)}
                  size={16}
                  icon={Trash2}
                  onClick={() => setYarns(yarns.filter((_, j) => i !== j))}
                />
                {!y.kitId && y.name.trim() && (
                  <label className="kitRegister">
                    <input
                      type="checkbox"
                      checked={!!y.register}
                      onChange={(e) => change({ register: e.target.checked })}
                    />
                    {tr('도구함에도 등록')}
                  </label>
                )}
              </div>
            )
          })}
          {invalid ? (
            <small role="alert" className="danger">
              {tr('사용량은 0~999999 사이로 소수점 둘째 자리까지 입력하세요.')}
            </small>
          ) : (
            !!sum.length && (
              <output className="usageTotal">
                <span>{tr('실 소요량 합계')}</span>
                <strong>{sum.map((s) => formatAmount(s.unit, s.amount)).join(' · ')}</strong>
              </output>
            )
          )}
        </section>
        <section>
          <div className="spread kitLinks">
            <h3>
              <PencilRuler />
              {tr('사용한 바늘')}
            </h3>
            <button
              type="button"
              className="link"
              disabled={filledNeedles.length >= 100}
              onClick={() => show('needle')}
            >
              {tr('바늘 보관함')}
            </button>
            <button
              type="button"
              className="link"
              disabled={needles.length >= 100}
              onClick={() => {
                added.current = 'needle'
                setNeedles([...needles, blankNeedle()])
              }}
            >
              <Plus size={16} />
              {tr('바늘 추가')}
            </button>
          </div>
          {needles.map((n, i) => {
            const change = (patch: Partial<NeedleInput>) =>
              setNeedles(needles.map((v, j) => (i === j ? { ...v, ...patch } : v)))
            return (
              <div className="materialLine" role="group" aria-label={tr('바늘 {0}', i + 1)} key={i}>
                <label>
                  {tr('바늘 굵기')}
                  <input
                    ref={i === needles.length - 1 ? (el) => focusAdded(el, 'needle') : undefined}
                    maxLength={120}
                    placeholder="4.5 mm"
                    value={n.size}
                    onChange={(e) => change({ size: e.target.value })}
                  />
                </label>
                <label>
                  {tr('사용 부위')}
                  <input
                    maxLength={120}
                    placeholder={tr('몸판, 고무단 등')}
                    value={n.use}
                    onChange={(e) => change({ use: e.target.value })}
                  />
                </label>
                <label className="needleBrand">
                  {tr('바늘 브랜드')}
                  <input
                    maxLength={120}
                    placeholder={tr('선택 사항')}
                    value={n.brand ?? ''}
                    onChange={(e) => change({ brand: e.target.value })}
                  />
                </label>
                <Icon
                  label={tr('바늘 {0} 삭제', i + 1)}
                  size={16}
                  icon={Trash2}
                  onClick={() => setNeedles(needles.filter((_, j) => i !== j))}
                />
                {n.model && <small className="kitModel">{n.model}</small>}
                {!n.kitId && n.brand?.trim() && n.size.trim() && (
                  <label className="kitRegister">
                    <input
                      type="checkbox"
                      checked={!!n.register}
                      onChange={(e) => change({ register: e.target.checked })}
                    />
                    {tr('도구함에도 등록')}
                  </label>
                )}
              </div>
            )
          })}
        </section>
        {error && (
          <small role="alert" className="danger">
            {error}
          </small>
        )}
        <footer>
          <button type="button" onClick={close}>
            {tr('취소')}
          </button>
          <button className="primary" disabled={invalid}>
            {tr('저장')}
          </button>
        </footer>
      </form>
    </Modal>
  )
}
