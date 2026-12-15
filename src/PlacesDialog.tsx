import { useState } from 'react'
import { Bookmark, ChevronRight, PanelsTopLeft, Pencil, Plus, Trash2 } from 'lucide-react'
import { tr } from './i18n'
import { region } from './model'
import { deletePlace, nameLimit, placeName, places, type PlaceKind } from './places'
import { Icon, Modal, type Base } from './ui'
import './places.css'

type Props = Pick<Base, 'b' | 'edit' | 'open'> & {
  removePin: boolean
  close: () => void
  select: (kind: PlaceKind, index: number) => void
  add: (kind: PlaceKind) => void
}

export function PlacesDialog({ b, edit, open, close, select, add, removePin }: Props) {
  const [removing, setRemoving] = useState<{ kind: PlaceKind; index: number } | undefined>(
    removePin ? { kind: 'pin', index: 0 } : undefined,
  )
  const [draft, setDraft] = useState<{ kind: PlaceKind; index: number; name: string }>()
  const [error, setError] = useState(false)
  function remove(kind: PlaceKind, index: number) {
    edit((next) => deletePlace(next, kind, index))
    setRemoving(undefined)
    if (removePin || (places(b, kind).length === 1 && !(kind === 'pin' ? b.reference : b.pin))) close()
  }
  if (removing) {
    const { kind, index } = removing
    const name = placeName(places(b, kind)[index], kind)
    const cancel = () => (removePin ? close() : setRemoving(undefined))
    return (
      <Modal title={tr('책갈피와 참고 자료')} close={cancel}>
        <p style={{ overflowWrap: 'anywhere' }}>{tr('‘{0}’ 항목을 삭제할까요?', name)}</p>
        <div className="spread">
          <button className="soft" onClick={cancel}>
            {tr('취소')}
          </button>
          <button className="danger" onClick={() => remove(kind, index)}>
            <Trash2 size={16} />
            {tr('삭제')}
          </button>
        </div>
      </Modal>
    )
  }
  function group(kind: PlaceKind) {
    const pins = kind === 'pin'
    const list = places(b, kind)
    return (
      <section className="placeGroup">
        <div className="spread">
          <h3>
            {pins ? <Bookmark /> : <PanelsTopLeft />}
            {tr(pins ? '책갈피' : '참고 자료')} <small>{list.length}</small>
          </h3>
          <button
            className="link"
            onClick={() => add(kind)}
            aria-label={tr(pins ? '책갈피 추가' : '참고 자료 추가')}
          >
            <Plus size={16} />
            {tr('추가')}
          </button>
        </div>
        {list.map((place, index) => {
          const name = placeName(place, kind)
          const active = !index && (pins || b.reference?.expanded)
          if (draft?.kind === kind && draft.index === index)
            return (
              <form
                key={index}
                className="placeEdit"
                onSubmit={(event) => {
                  event.preventDefault()
                  const value = draft.name.trim()
                  if (!value) return
                  if (list.some((other, i) => i !== index && placeName(other, kind) === value)) {
                    setError(true)
                    return
                  }
                  edit((next) => {
                    places(next, kind)[index].name = value
                  })
                  setDraft(undefined)
                }}
              >
                <input
                  autoFocus
                  onFocus={(e) => e.target.select()}
                  value={draft.name}
                  maxLength={nameLimit}
                  required
                  aria-label={tr(pins ? '책갈피 이름' : '참고 자료 이름')}
                  onChange={(e) => {
                    setError(false)
                    setDraft({ ...draft, name: e.target.value })
                  }}
                />
                <button type="button" onClick={() => setDraft(undefined)}>
                  {tr('취소')}
                </button>
                <button className="soft" disabled={!draft.name.trim()}>
                  {tr('저장')}
                </button>
                {error && (
                  <small role="alert">{tr('이미 사용 중인 이름이에요. 다른 이름을 정해 주세요.')}</small>
                )}
              </form>
            )
          return (
            <div className="placeRow" key={index} data-current={active || undefined}>
              <button className="placeJump" onClick={() => select(kind, index)}>
                <span>
                  <b>{name}</b>
                  <small>
                    {tr('{0}쪽', place.page + 1)}
                    {active && ' · ' + tr('현재')}
                  </small>
                </span>
                <ChevronRight size={16} />
              </button>
              <Icon
                icon={Pencil}
                label={tr('{0} 이름 변경', name)}
                onClick={() => {
                  setError(false)
                  setDraft({ kind, index, name })
                }}
              />
              <Icon
                icon={Trash2}
                label={pins && !place.name ? tr('책갈피 지우기') : tr('{0} 삭제', name)}
                onClick={() => {
                  setDraft(undefined)
                  if (pins && !place.name) remove(kind, index)
                  else setRemoving({ kind, index })
                }}
              />
            </div>
          )
        })}
        {!list.length && (
          <small>{tr(pins ? '책갈피를 놓을 줄을 누르세요' : '참고할 영역을 드래그하세요')}</small>
        )}
        {pins && b.pin && (
          <button
            className="placeRegion"
            onClick={() => {
              const pin = b.pin!
              close()
              open({
                name: 'region',
                index: -1,
                draft: region(pin.page, [...pin.rect], pin.name || tr('책갈피 구간'), 1, 1),
              })
            }}
          >
            {tr('이 위치로 구간 만들기')}
          </button>
        )}
      </section>
    )
  }
  return (
    <Modal title={tr('책갈피와 참고 자료')} close={close}>
      {group('pin')}
      {group('reference')}
    </Modal>
  )
}
