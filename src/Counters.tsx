import { tr } from './i18n.ts'
import { ChevronDown, Hash, Minus, Pencil, Plus, RotateCcw, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { counterUnits, type IndependentCounter } from './model'
import { Icon, Modal, type Base } from './ui'
import './counters.css'

type Props = Pick<Base, 'b' | 'edit'>
export function Counters({
  b,
  edit,
  open,
  locked = false,
  managing = false,
}: Props & Pick<Base, 'open'> & { locked?: boolean; managing?: boolean }) {
  const list = b.independent ?? []
  const selected = b.selectedCounter ?? list[0]?.id
  const add = () => open({ name: 'counter' })
  if (!managing && (!list.length || b.hideCounter)) return null
  const visible = managing ? list : list.filter((c) => c.id === selected)
  function adjust(id: string, delta: 1 | -1) {
    edit((book) => {
      const counter = book.independent?.find((c) => c.id === id)
      if (!counter) return
      const next = counter.value + delta
      if (next < 0 || !Number.isSafeInteger(next)) return
      counter.value = next
      book.selectedCounter = id
    })
  }
  return (
    <section
      aria-label={tr('독립 카운터')}
      className={'tallies' + (!list.length ? ' empty' : '')}
      inert={locked}
    >
      {!list.length ? (
        <button className="newTally" onClick={add}>
          <Plus size={16} />
          {tr('독립 카운터 추가')}
        </button>
      ) : (
        <>
          {managing && (
            <div className="spread tallyHead">
              <h3>
                <Hash />
                {tr('독립 카운터')}
              </h3>
              <Icon label={tr('독립 카운터 추가')} icon={Plus} onClick={add} />
            </div>
          )}
          <div className="tallyList">
            {visible.map((c) => {
              const configure = () => open({ name: 'counter', id: c.id })
              return (
                <div className={'tallyRow' + (c.id === selected ? ' chosen' : '')} key={c.id}>
                  {(managing || list.length === 1) && (
                    <button
                      className="tallyName"
                      onClick={configure}
                      title={c.name + ' ' + tr('수정')}
                      aria-label={c.name + ' ' + tr('카운터 수정')}
                    >
                      <span>{c.name}</span>
                      <Pencil size={16} />
                    </button>
                  )}
                  {!managing && list.length > 1 && (
                    <label className="tallyPick">
                      <span>{c.name}</span>
                      <ChevronDown size={16} />
                      <select
                        aria-label={tr('독립 카운터 선택')}
                        value={c.id}
                        onChange={(e) =>
                          edit((book) => {
                            book.selectedCounter = e.target.value
                          })
                        }
                      >
                        {list.map((option) => (
                          <option key={option.id} value={option.id}>
                            {option.name} · {option.value}
                            {tr(option.unit)}
                          </option>
                        ))}
                      </select>
                    </label>
                  )}
                  <div className="row tallySteps">
                    <Icon
                      label={c.name + ' 1' + tr(c.unit) + ' ' + tr('내리기')}
                      icon={Minus}
                      disabled={!c.value}
                      onClick={() => adjust(c.id, -1)}
                    />
                    <button
                      className="tallyValue"
                      aria-label={c.name + ' ' + tr('값 수정')}
                      onClick={configure}
                    >
                      <span aria-live="polite">
                        {c.value}
                        <small>{tr(c.unit)}</small>
                      </span>
                    </button>
                    <Icon
                      className="tallyUp"
                      label={c.name + ' 1' + tr(c.unit) + ' ' + tr('올리기')}
                      icon={Plus}
                      disabled={c.value === Number.MAX_SAFE_INTEGER}
                      onClick={() => adjust(c.id, 1)}
                    />
                  </div>
                </div>
              )
            })}
          </div>
          {managing && (
            <label className="showTally">
              <input
                type="checkbox"
                checked={!b.hideCounter}
                onChange={(e) =>
                  edit((v) => {
                    v.hideCounter = !e.target.checked
                  })
                }
              />
              {tr('선택한 카운터를 작업 화면에 표시')}
            </label>
          )}
        </>
      )}
    </section>
  )
}

export function CounterEditor({ b, edit, id, close }: Props & { id?: string; close: () => void }) {
  const counter = b.independent?.find((c) => c.id === id)
  const [name, setName] = useState(counter?.name ?? '')
  const [unit, setUnit] = useState<IndependentCounter['unit']>(counter?.unit ?? '단')
  const [value, setValue] = useState(String(counter?.value ?? 0))
  const [deleting, setDeleting] = useState(false)
  const trimmed = name.trim()
  const duplicate = b.independent?.some((c) => c.id !== id && c.name === trimmed)
  const valid = /^\d+$/.test(value) && Number.isSafeInteger(Number(value))
  const canSave = !!trimmed && !duplicate && valid
  function save() {
    if (!canSave) return
    const next = { id: counter?.id ?? crypto.randomUUID(), name: trimmed, value: Number(value), unit }
    edit((book) => {
      const list = (book.independent ??= [])
      const index = list.findIndex((c) => c.id === next.id)
      if (index < 0) list.push(next)
      else list[index] = next
      if (index < 0) book.hideCounter = false
      book.selectedCounter = next.id
    })
    close()
  }
  function remove() {
    edit((book) => {
      book.independent = book.independent?.filter((c) => c.id !== id)
      if (book.selectedCounter === id) book.selectedCounter = book.independent?.[0]?.id
    })
    close()
  }
  if (deleting && counter)
    return (
      <Modal title={tr('독립 카운터 삭제')} close={() => setDeleting(false)} key="delete">
        <p>
          ‘{counter.name}
          {tr('’ 카운터를 삭제할까요? 현재 값(')}
          {counter.value}
          {tr(counter.unit)}
          {tr(')도 함께 사라져요.')}
        </p>
        <footer>
          <button onClick={() => setDeleting(false)}>{tr('취소')}</button>
          <button className="primary" onClick={remove}>
            {tr('삭제')}
          </button>
        </footer>
      </Modal>
    )
  return (
    <Modal title={counter ? tr('독립 카운터 수정') : tr('독립 카운터 추가')} close={close}>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          save()
        }}
      >
        <label>
          {tr('카운터 이름')}
          <input
            data-initial-focus
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder={tr('예: 왼쪽 소매, 꽈배기 반복')}
          />
        </label>
        <div className="fields">
          <label>
            {counter ? tr('현재 값') : tr('시작 값')}
            <input
              type="number"
              inputMode="numeric"
              min={0}
              step={1}
              required
              value={value}
              onFocus={(e) => e.currentTarget.select()}
              onChange={(e) => setValue(e.target.value)}
            />
          </label>
          <label>
            {tr('단위')}
            <select value={unit} onChange={(e) => setUnit(e.target.value as IndependentCounter['unit'])}>
              {counterUnits.map((u) => (
                <option key={u} value={u}>
                  {tr(u)}
                </option>
              ))}
            </select>
          </label>
        </div>
        {duplicate ? (
          <p role="alert" className="danger">
            {tr('이미 사용 중인 이름이에요. 다른 이름을 정해 주세요.')}
          </p>
        ) : value && !valid ? (
          <p role="alert" className="danger">
            {tr('0 이상의 정수를 입력하세요.')}
          </p>
        ) : (
          <p>{tr('이 도안에서만 사용하며 메인 단수와 따로 세요.')}</p>
        )}
        {counter && (
          <div className="spread tallyEdit">
            <button type="button" onClick={() => setValue('0')} disabled={value === '0'}>
              <RotateCcw size={16} />
              {tr('0으로 초기화')}
            </button>
            <button className="danger" type="button" onClick={() => setDeleting(true)}>
              <Trash2 size={16} />
              {tr('카운터 삭제')}
            </button>
          </div>
        )}
        <footer>
          <button type="button" onClick={close}>
            {tr('취소')}
          </button>
          <button className="primary" type="submit" disabled={!canSave}>
            {counter ? tr('저장') : tr('추가')}
          </button>
        </footer>
      </form>
    </Modal>
  )
}
