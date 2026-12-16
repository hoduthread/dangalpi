import { useEffect, useRef, useState } from 'react'
import { ArrowLeft, Check, ImagePlus, Pencil, PencilRuler, Plus, Spool, Trash2, X } from 'lucide-react'
import { tr } from './i18n'
import { Icon, Modal } from './ui'
import { kitItems, library, storeKit, KitChanged } from './storage'
import { KitTransfer } from './KitTransfer'
import type { FolderSync } from './useDriveSync'
import {
  kitName,
  metricSize,
  needleKinds,
  newItem,
  orderSizes,
  tipSizes,
  type KitItem,
  type KitKind,
} from './kit'
import { compressPhoto } from './photos'
import { Photo } from './WorkPhotos'
import type { Book } from './model'
import './kit.css'

function TipGrid({
  options,
  selected,
  change,
}: {
  options: string[]
  selected: string[]
  change: (sizes: string[]) => void
}) {
  return (
    <div className="tipGrid">
      {options.map((size) => (
        <button
          key={size}
          type="button"
          aria-label={size}
          aria-pressed={selected.includes(size)}
          onClick={() =>
            change(
              selected.includes(size)
                ? selected.filter((s) => s !== size)
                : orderSizes([...selected, size]),
            )
          }
        >
          {selected.includes(size) && <Check size={13} />}
          {size.replace(/ mm$/, '')}
        </button>
      ))}
    </div>
  )
}

function KitEditor({
  initial,
  close,
  saved,
}: {
  initial: KitItem
  close: () => void
  saved: (item: KitItem) => void
}) {
  const [item, set] = useState(initial)
  const [photo, image] = useState<Blob | null>()
  const [busy, wait] = useState(false)
  const [error, fail] = useState('')
  const [extra, custom] = useState('')
  const [options, choices] = useState(() =>
    orderSizes([...tipSizes, ...(initial.type === '조립식' ? initial.sizes : [])]),
  )
  const file = useRef<HTMLInputElement>(null)
  const yarn = item.kind === 'yarn'
  const setMode = !yarn && item.type === '조립식'
  const patch = (next: Partial<KitItem>) => set((old) => ({ ...old, ...next }))
  const sizes = setMode ? item.sizes : item.sizes.slice(0, 1)
  const parsed = metricSize(extra)
  const validName = !!kitName(item) && kitName(item).length <= 120
  const ready =
    validName &&
    (yarn || (sizes.length > 0 && !!sizes[0].trim()) || (setMode && !!parsed)) &&
    (!setMode || !extra.trim() || !!parsed)
  const field = (
    key:
      | 'brand'
      | 'name'
      | 'color'
      | 'length'
      | 'weight'
      | 'fiber'
      | 'stock'
      | 'cost'
      | 'store'
      | 'cable'
      | 'material',
    label: string,
    placeholder?: string,
  ) => (
    <label>
      {tr(label)}
      <input
        maxLength={120}
        placeholder={placeholder ?? tr('선택 사항')}
        value={item[key] ?? ''}
        onChange={(e) => patch({ [key]: e.target.value })}
      />
    </label>
  )
  function addSize() {
    if (!parsed) return
    choices(orderSizes([...options, parsed]))
    patch({ sizes: orderSizes([...sizes, parsed]) })
    custom('')
  }
  async function submit() {
    if (!ready || busy) return
    const next = {
      ...item,
      name: item.name.trim(),
      brand: item.brand.trim(),
      color: item.color?.trim(),
      sizes: setMode && parsed ? orderSizes([...sizes, parsed]) : sizes.map((s) => s.trim()),
    }
    wait(true)
    try {
      await storeKit(next, photo, false, initial)
      saved(next)
    } catch (e) {
      fail(
        e instanceof KitChanged
          ? tr('다른 곳에서 변경됐어요. 항목을 다시 열어 주세요.')
          : tr('저장 실패 · 기기 공간을 확인하고 백업하세요.'),
      )
      wait(false)
    }
  }
  async function attach(f: File) {
    wait(true)
    fail('')
    try {
      image(await compressPhoto(f))
      patch({ photo: true })
    } catch {
      fail(tr('사진을 열 수 없어요.'))
    } finally {
      wait(false)
    }
  }
  const cancel = () => {
    if (!busy) close()
  }
  return (
    <Modal title={tr(yarn ? '실 정보' : '바늘 정보')} close={cancel} wide>
      <form
        className="kitEditor"
        inert={busy}
        onSubmit={(e) => {
          e.preventDefault()
          void submit()
        }}
      >
        {!yarn && (
          <div className="kitKinds" role="group" aria-label={tr('바늘 종류')}>
            {needleKinds.map((type) => (
              <button
                type="button"
                key={type}
                aria-pressed={item.type === type}
                onClick={() => {
                  if (type === item.type) return
                  if (type === '조립식') {
                    const values = item.sizes.map(metricSize).filter((s): s is string => !!s)
                    choices(orderSizes([...options, ...values]))
                    patch({ type, sizes: orderSizes(values) })
                  } else patch({ type })
                }}
              >
                {tr(type)}
              </button>
            ))}
          </div>
        )}
        <div className="fields">
          {field('brand', yarn ? '브랜드' : '바늘 브랜드')}
          {field('name', '제품명')}
        </div>
        {!validName && <small>{tr('브랜드나 제품명을 입력하세요. 합쳐서 120자까지 가능해요.')}</small>}
        {yarn ? (
          <>
            <div className="fields">
              {field('color', '색상 · 로트')}
              {field('stock', '보유 수량', tr('4볼'))}
            </div>
            <div className="fields">
              {field('weight', '한 볼 무게 (g)', '50')}
              {field('length', '한 볼 길이 (m)', '120')}
            </div>
            <div className="kitPhoto">
              <input
                type="file"
                ref={file}
                hidden
                accept="image/*"
                aria-label={tr('실 사진')}
                disabled={busy}
                onChange={(e) => {
                  const f = e.target.files?.[0]
                  if (f) void attach(f)
                  e.target.value = ''
                }}
              />
              <button
                type="button"
                className="soft"
                disabled={busy}
                aria-label={tr('실 사진')}
                onClick={() => file.current?.click()}
              >
                {item.photo ? (
                  <Photo key={photo ? 'draft' : 'saved'} id={'kit:' + item.id} blob={photo ?? undefined} />
                ) : (
                  <ImagePlus />
                )}
                {tr('실 사진')}
              </button>
              {item.photo && (
                <Icon
                  label={tr('사진 빼기')}
                  disabled={busy}
                  icon={X}
                  onClick={() => {
                    image(null)
                    patch({ photo: false })
                  }}
                />
              )}
            </div>
          </>
        ) : setMode ? (
          <section className="kitSizes">
            <div className="spread">
              <b>
                {tr('보유한 굵기 (mm)')} · {tr('{0}개 선택', sizes.length)}
              </b>
              <button
                type="button"
                className="link"
                disabled={!sizes.length}
                onClick={() => patch({ sizes: [] })}
              >
                {tr('전체 해제')}
              </button>
            </div>
            <TipGrid options={options} selected={sizes} change={(sizes) => patch({ sizes })} />
            <div className="kitExtra">
              <input
                aria-label={tr('목록에 없는 굵기 (mm)')}
                placeholder={tr('목록에 없는 굵기 (mm)')}
                inputMode="decimal"
                maxLength={10}
                value={extra}
                onChange={(e) => custom(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault()
                    addSize()
                  }
                }}
              />
              <button type="button" className="soft" disabled={!parsed} onClick={addSize}>
                <Plus size={16} />
                {tr('추가')}
              </button>
            </div>
            {extra.trim() && !parsed && (
              <small role="alert" className="danger">
                {tr('0보다 크고 100 이하인 mm 값을 소수 둘째 자리까지 입력하세요.')}
              </small>
            )}
          </section>
        ) : (
          <label>
            {tr('바늘 굵기')}
            <input
              maxLength={120}
              value={sizes[0] ?? ''}
              placeholder="4.5 mm"
              onChange={(e) => patch({ sizes: [e.target.value] })}
            />
          </label>
        )}
        <details>
          <summary>{tr('상세 정보')}</summary>
          {yarn ? (
            <>
              {field('fiber', '소재 · 혼용률')}
              <div className="fields">
                {field('store', '구매처')}
                {field('cost', '구매 가격')}
              </div>
            </>
          ) : (
            <>
              <div className="fields">
                {field('length', '바늘 길이', '13 cm')}
                {field('cable', '케이블 길이', '60, 80 cm')}
              </div>
              {field('material', '바늘 소재')}
            </>
          )}
          <label>
            {tr('메모')}
            <textarea
              rows={2}
              maxLength={1000}
              value={item.note ?? ''}
              onChange={(e) => patch({ note: e.target.value })}
            />
          </label>
        </details>
        {error && (
          <small role="alert" className="danger">
            {error}
          </small>
        )}
        <footer>
          <button type="button" onClick={cancel}>
            {tr('취소')}
          </button>
          <button className="primary" disabled={!ready || busy}>
            {tr('저장')}
          </button>
        </footer>
      </form>
    </Modal>
  )
}

type Props = {
  drive?: () => void
  sync?: FolderSync
  close: () => void
  back?: () => void
  pick?: KitKind
  choose?: (item: KitItem, sizes: string[]) => void
  capacity?: number
}
export function KitDialog({ close, back, pick, choose, capacity = 100, drive, sync }: Props) {
  const [backup, showBackup] = useState(false)
  const [revision, refresh] = useState(0)
  const [kind, switchTo] = useState<KitKind>(pick ?? 'needle')
  const [items, list] = useState<KitItem[]>()
  const [books, projects] = useState<Book[]>([])
  const [editing, edit] = useState<KitItem>()
  const [deleting, remove] = useState<KitItem>()
  const [query, search] = useState('')
  const [error, fail] = useState('')
  const [selection, select] = useState<{ id: string; sizes: string[] }>()
  useEffect(() => {
    let active = true
    const reload = () => refresh((n) => n + 1)
    window.addEventListener('dangalpi-kit-received', reload)
    window.addEventListener('dangalpi-kit', reload)
    Promise.all([kitItems(), pick ? Promise.resolve([]) : library()])
      .then(([tools, works]) => {
        if (active) {
          select(undefined)
          list(tools)
          projects(works)
        }
      })
      .catch(() => {
        if (active) fail(tr('목록을 불러올 수 없어요. 다시 열어 주세요.'))
      })
    return () => {
      window.removeEventListener('dangalpi-kit-received', reload)
      window.removeEventListener('dangalpi-kit', reload)
      active = false
    }
  }, [pick, revision])
  if (editing)
    return (
      <KitEditor
        initial={editing}
        close={() => edit(undefined)}
        saved={(item) => {
          list([item, ...(items ?? []).filter((t) => t.id !== item.id)])
          edit(undefined)
          search('')
          fail('')
          select(undefined)
        }}
      />
    )
  if (deleting)
    return (
      <Modal title={tr('‘{0}’ 항목을 삭제할까요?', kitName(deleting))} close={() => remove(undefined)}>
        <p>{tr('도구함에서만 삭제해요. 작품에 저장한 정보는 남아요.')}</p>
        {error && <small role="alert">{error}</small>}
        <footer>
          <button onClick={() => remove(undefined)}>{tr('취소')}</button>
          <button
            className="primary"
            onClick={async () => {
              try {
                await storeKit(deleting, undefined, true)
                list(items?.filter((t) => t.id !== deleting.id))
                remove(undefined)
                fail('')
              } catch (e) {
                fail(
                  e instanceof KitChanged
                    ? tr('다른 곳에서 변경됐어요. 항목을 다시 열어 주세요.')
                    : tr('저장 실패'),
                )
              }
            }}
          >
            {tr('삭제')}
          </button>
        </footer>
      </Modal>
    )
  const yarn = kind === 'yarn'
  const term = query.trim().toLocaleLowerCase()
  const visible = items?.filter(
    (t) =>
      t.kind === kind &&
      [kitName(t), t.color, t.type && tr(t.type), ...t.sizes].some((s) =>
        s?.toLocaleLowerCase().includes(term),
      ),
  )
  return (
    <Modal title={tr(pick ? (yarn ? '실 선택' : '바늘 선택') : '내 뜨개도구함')} close={close} wide>
      {back && (
        <div className="toolNav">
          <button className="link" onClick={back}>
            <ArrowLeft size={16} />
            {tr('뜨개 도구')}
          </button>
          {drive && (
            <button className="link" aria-expanded={backup} onClick={() => showBackup(!backup)}>
              {tr('백업 및 복원')}
            </button>
          )}
        </div>
      )}
      {backup && drive && <KitTransfer drive={drive} sync={sync} />}
      {!pick && (
        <div className="manageNav">
          {(['needle', 'yarn'] as const).map((k) => (
            <button
              key={k}
              aria-pressed={kind === k}
              onClick={() => {
                switchTo(k)
                search('')
              }}
            >
              {k === 'yarn' ? <Spool /> : <PencilRuler />}
              {tr(k === 'yarn' ? '실 보관함' : '바늘 보관함')}
            </button>
          ))}
        </div>
      )}
      <div className="kitToolbar">
        <input
          type="search"
          aria-label={tr('도구함 검색')}
          placeholder={tr('도구함 검색')}
          value={query}
          onChange={(e) => search(e.target.value)}
        />
        <button className="primary" disabled={!items} onClick={() => edit(newItem(kind))}>
          <Plus size={16} />
          {tr(yarn ? '실 등록' : '바늘 등록')}
        </button>
      </div>
      {error && <p role="alert">{error}</p>}
      {visible?.length === 0 && (
        <p className="info">
          {tr(
            term
              ? '검색 결과가 없어요.'
              : yarn
                ? '실을 등록하면 작품마다 꺼내 쓸 수 있어요.'
                : '조립식 바늘은 가진 굵기를 한 번에 등록할 수 있어요.',
          )}
        </p>
      )}
      {visible?.map((item) => {
        const selected = selection?.id === item.id ? selection.sizes : []
        const uses = books.filter((b) =>
          (yarn ? b.materials?.yarns : b.materials?.needles)?.some((row) => row.kitId === item.id),
        )
        const multi = !yarn && item.type === '조립식'
        return (
          <article className="kitItem" key={item.id}>
            <div className="kitHead">
              <i>
                {item.photo ? (
                  <Photo key={revision} id={'kit:' + item.id} />
                ) : yarn ? (
                  <Spool />
                ) : (
                  <PencilRuler />
                )}
              </i>
              <div>
                <b>{kitName(item)}</b>
                <small>
                  {(yarn
                    ? [item.color, item.stock]
                    : [tr(item.type ?? '기타'), !multi && item.sizes[0], item.length]
                  )
                    .filter(Boolean)
                    .join(' · ')}
                </small>
              </div>
              {!pick && (
                <>
                  <Icon icon={Pencil} label={tr('수정')} onClick={() => edit(item)} />
                  <Icon icon={Trash2} label={tr('삭제')} onClick={() => remove(item)} />
                </>
              )}
              {pick && !multi && (
                <button className="soft" onClick={() => choose?.(item, item.sizes)}>
                  {tr('선택')}
                </button>
              )}
            </div>
            {multi &&
              (pick ? (
                <>
                  <b>{tr('작품에 쓸 굵기 (mm)')}</b>
                  <TipGrid
                    options={item.sizes}
                    selected={selected}
                    change={(sizes) => select({ id: item.id, sizes })}
                  />
                  <button
                    className="primary"
                    disabled={!selected.length || selected.length > capacity}
                    onClick={() => choose?.(item, selected)}
                  >
                    {tr('선택한 굵기 추가')} · {selected.length}
                  </button>
                </>
              ) : (
                <div className="ownedSizes">
                  {item.sizes.map((size) => (
                    <span key={size}>{size}</span>
                  ))}
                </div>
              ))}
            {!pick && (
              <details>
                <summary>
                  {tr('사용한 작품')} · {uses.length}
                </summary>
                {uses.length === 0 && <small>{tr('아직 연결한 작품이 없어요.')}</small>}
                {uses.map((b) => (
                  <div key={b.id} className="kitUse">
                    <b>{b.title}</b> ·{' '}
                    {tr(
                      b.projectState === 'finished'
                        ? '완성'
                        : b.projectState === 'paused'
                          ? '잠시 보류'
                          : '뜨는 중',
                    )}
                    <small>
                      {yarn
                        ? b.materials?.yarns
                            .filter((v) => v.kitId === item.id)
                            .map((v) =>
                              [
                                v.color,
                                v.amount !== undefined &&
                                  v.amount + (v.unit === 'ball' ? tr('볼') : v.unit),
                              ]
                                .filter(Boolean)
                                .join(' · '),
                            )
                            .join(', ')
                        : b.materials?.needles
                            .filter((v) => v.kitId === item.id)
                            .map((v) => [v.size, v.use].filter(Boolean).join(' · '))
                            .join(', ')}
                    </small>
                  </div>
                ))}
              </details>
            )}
          </article>
        )
      })}
      {!pick && !backup && (
        <small>
          {sync?.kit
            ? tr('도구함 동기화') + ' · ' + (sync.error || sync.status || 'Drive')
            : tr(
                '도구함은 이 브라우저에 저장돼요. 다른 기기에서는 백업 파일이나 도구함 동기화를 이용하세요.',
              )}
        </small>
      )}
    </Modal>
  )
}
