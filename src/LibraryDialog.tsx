import { tr, language } from './i18n.ts'
import {
  ArrowUpRight,
  BookOpen,
  Check,
  Star,
  ChevronDown,
  Cloud,
  FileText,
  Folder,
  FolderInput,
  FolderPlus,
  Inbox,
  Layers,
  Ellipsis,
  Pencil,
  Plus,
  Search,
  Trash2,
} from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { rowProgress, projectStates, stateNames, type ProjectState, type Book } from './model'
import { renderCover } from './render'
import { matchesMaterials } from './materials'
import {
  bookshelf,
  duplicateBook,
  saveLibrarySort,
  markBooks,
  type ShelfMark,
  type FolderChange,
} from './storage'
import { ShelfMenu, type ShelfAnchor, type ShelfAction } from './ShelfMenu'
import { Icon, Modal } from './ui'
import { useShelfDrag } from './useShelfDrag'
import './library.css'
import { DriveWorks, WorkActions, type WorkChoice, type WorkProps } from './DriveWorks'

type Shelf = Awaited<ReturnType<typeof bookshelf>>
type Form = 'create' | 'rename' | 'remove' | 'move'
type Props = WorkProps & {
  current: Book
  single: boolean
  initialCloud: boolean
  drive: () => void
  close: () => void
  add: (folder?: string) => void
  choose: (book: Book) => void
  deleteBook: (book: Book) => Promise<void>
  changed: (books: Book[]) => void
}

const cloudFolder = Symbol('cloud')
type Category = string | null | typeof cloudFolder
const stateOptions = () =>
  projectStates.map((state) => (
    <option key={state} value={state}>
      {tr(stateNames[state])}
    </option>
  ))
const labels = { pdf: 'PDF', image: '사진', demo: '예시', text: '글 도안' }
const titles = { create: '새 폴더', rename: '폴더 이름 변경', remove: '폴더 삭제', move: '폴더 이동' }

function Cover({ book, cache }: { book: Book; cache: Map<string, Blob> }) {
  const root = useRef<HTMLDivElement>(null)
  const [src, setSrc] = useState('')
  useEffect(() => {
    if (book.kind === 'text') return
    const controller = new AbortController()
    let url = ''
    const load = async () => {
      const blob = cache.get(book.id) ?? (await renderCover(book, controller.signal))
      if (!blob || controller.signal.aborted) return
      cache.set(book.id, blob)
      url = URL.createObjectURL(blob)
      setSrc(url)
    }
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return
        observer.disconnect()
        // A missing or unreadable cover must not prevent opening the original.
        load().catch(() => {})
      },
      { rootMargin: '140px' },
    )
    observer.observe(root.current!)
    return () => {
      observer.disconnect()
      controller.abort()
      if (url) URL.revokeObjectURL(url)
    }
  }, [book.id, cache])
  return (
    <div className="shelfCover" ref={root} aria-hidden="true">
      {book.kind === 'text' ? (
        <div className="paperText">
          <FileText size={20} />
          <strong>{book.pieces[0].name}</strong>
          {book.pieces[0].source.slice(0, 160)}
        </div>
      ) : src ? (
        <img src={src} alt="" draggable={false} />
      ) : (
        <BookOpen size={30} />
      )}
    </div>
  )
}

export function LibraryDialog({
  current,
  single,
  initialCloud,
  drive,
  close,
  add,
  choose,
  changed,
  deleteBook,
  ...work
}: Props) {
  const [details, showDetails] = useState<WorkChoice>()
  const { sync } = work
  const [data, setData] = useState<Shelf>()
  const [category, filterBy] = useState<Category>(
    single ? (current.folder ?? '') : initialCloud ? cloudFolder : null,
  )
  const cloud = category === cloudFolder
  const filter = cloud ? null : category
  const [query, search] = useState('')
  const [stateFilter, setStateFilter] = useState<ProjectState | 'all'>('all')
  const [starredOnly, setStarredOnly] = useState(false)
  const [order, sort] = useState('recent')
  const [selected, select] = useState<string[] | null>(single ? [current.id] : null)
  const [form, edit] = useState<Form | null>(single ? 'move' : null)
  const [menu, setMenu] = useState<ShelfAnchor>()
  const dismiss = useCallback(() => setMenu(undefined), [])
  const [target, setTarget] = useState<{ action: 'rename' | 'delete' | 'move'; book: Book }>()
  const [newTarget, setNewTarget] = useState(false)
  const [waiting, wait] = useState(false)
  const [error, fail] = useState('')
  const [notice, report] = useState('')
  const [cache] = useState(() => new Map<string, Blob>())
  const grid = useRef<HTMLDivElement>(null)
  useEffect(() => {
    bookshelf()
      .then((result) => {
        setData(result)
        if (result.sort === 'title') sort('title')
      })
      .catch(() => fail(tr('목록을 불러올 수 없어요. 내 도안을 다시 열어 주세요.')))
  }, [])
  const { books = [], folders = [] } = data ?? {}
  const counts = new Map<string, number>()
  for (const book of books) {
    const name = book.folder ?? ''
    counts.set(name, (counts.get(name) ?? 0) + 1)
  }
  const term = query.trim().toLocaleLowerCase()
  const visible = (cloud ? [] : books)
    .filter(
      (book) =>
        (!starredOnly || book.favorite) &&
        (stateFilter === 'all' || (book.projectState ?? 'knitting') === stateFilter) &&
        (filter === null || (book.folder ?? '') === filter) &&
        (book.title.toLocaleLowerCase().includes(term) || matchesMaterials(book.materials, term)),
    )
    .sort((a, b) =>
      order === 'title'
        ? a.title.localeCompare(b.title, language(), { numeric: true })
        : Number(!!b.favorite) - Number(!!a.favorite) || b.updated - a.updated,
    )
  const matches = visible.map((book) => book.id)
  const all = !!matches.length && matches.every((id) => selected?.includes(id))
  useEffect(() => {
    grid.current?.scrollTo(0, 0)
  }, [category, query, order, stateFilter, starredOnly])
  function changeFilter(name: Category) {
    filterBy(name)
    search('')
    report('')
    fail('')
  }
  function openForm(action: Form) {
    fail('')
    report('')
    setNewTarget(false)
    edit(action)
  }
  function cancel() {
    if (waiting) return
    if (single) return close()
    edit(null)
    setTarget(undefined)
    fail('')
  }
  function projectFor(book: Book) {
    const project = sync?.projects.find((p) => p.id === sync.projectId(book.id))
    const review = !!project && (sync?.conflicts.has(book.id) || sync?.newer(book.id, project))
    return { project, review }
  }
  function openBook(book: Book) {
    const { project, review } = projectFor(book)
    if (review) showDetails({ local: book, project })
    else choose(book)
  }
  function menuAction(action: ShelfAction) {
    if (!menu || waiting) return
    const { book } = menu
    dismiss()
    fail('')
    report('')
    if (action === 'open') return openBook(book)
    if (action === 'copy') return void changeBook(book, action)
    setTarget({ book, action })
    if (action === 'move') openForm('move')
  }
  async function changeBook(book: Book, action: 'copy' | 'delete' | 'rename', title = '') {
    if (waiting) return
    wait(true)
    fail('')
    try {
      if (action === 'copy') {
        const copy = await duplicateBook(
          book.id,
          books.map((item) => item.title),
        )
        setData((prev) => prev && { ...prev, books: [copy, ...prev.books] })
        report(tr('‘{0}’을 만들었어요.', copy.title))
      } else if (action === 'rename') {
        const [updated] = await markBooks([book.id], { title })
        setData(
          (prev) =>
            prev && { ...prev, books: prev.books.map((item) => (item.id === book.id ? updated : item)) },
        )
        changed([updated])
        if (!title.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase())) search('')
      } else {
        await deleteBook(book)
        if (book.id === current.id) return
        cache.delete(book.id)
        setData((prev) => prev && { ...prev, books: prev.books.filter((item) => item.id !== book.id) })
        report(tr('‘{0}’ 도안을 이 브라우저에서 삭제했어요.', book.title))
      }
      setTarget(undefined)
    } catch (e) {
      fail(
        e instanceof Error && !(e instanceof DOMException)
          ? e.message
          : tr('변경 내용을 저장하지 못했어요. 저장 공간을 확인하세요.'),
      )
    } finally {
      wait(false)
    }
  }
  async function mark(ids: string[], value: ShelfMark) {
    if (waiting || !ids.length) return
    wait(true)
    fail('')
    report('')
    try {
      const updates = await markBooks(ids, value)
      const byId = new Map(updates.map((item) => [item.id, item]))
      setData((prev) => prev && { ...prev, books: prev.books.map((item) => byId.get(item.id) ?? item) })
      changed(updates)
      if (selected) {
        select(null)
        if ('projectState' in value)
          report(ids.length + tr('개 도안 ·') + ' ' + tr(stateNames[value.projectState]))
      }
    } catch {
      fail(tr('도안 표시를 저장하지 못했어요. 내 도안을 다시 열어 주세요.'))
    } finally {
      wait(false)
    }
  }
  const { drag, chip, start, skipClick } = useShelfDrag((ids, name) => {
    const moving = books.filter((book) => ids.includes(book.id) && (book.folder ?? '') !== name)
    if (!moving.length) return
    void apply({ kind: 'move', ids: moving.map((book) => book.id), name }, true)
  })
  async function apply(change: FolderChange, dropped = false) {
    if (waiting) return
    wait(true)
    fail('')
    try {
      const next = await bookshelf(change)
      setData(next)
      changed(next.changed)
      if (single) return close()
      if ((dropped || target?.action === 'move') && change.kind === 'move') {
        // Keep the current folder, filters and search for the next move.
        report(
          next.changed.length + tr('개 도안을') + ' ' + (change.name || tr('미분류')) + tr('에 옮겼어요.'),
        )
        if (selected?.some((id) => change.ids.includes(id))) select(null)
        edit(null)
        setTarget(undefined)
        return
      }
      if (change.kind === 'remove') {
        changeFilter(null)
        report(tr('폴더를 삭제했어요. 안에 있던 도안은 미분류에 있어요.'))
      } else {
        changeFilter(change.name)
        if (change.kind === 'move')
          report(
            (selected?.length ?? 0) +
              tr('개 도안을') +
              ' ' +
              (change.name || tr('미분류')) +
              tr('에 정리했어요.'),
          )
      }
      setStateFilter('all')
      setStarredOnly(false)
      select(null)
      edit(null)
    } catch (e) {
      fail(
        e instanceof Error && !(e instanceof DOMException)
          ? e.message
          : tr('변경 내용을 저장하지 못했어요. 저장 공간을 확인하세요.'),
      )
    } finally {
      wait(false)
    }
  }
  if (target && target.action !== 'move') {
    const { book, action } = target
    const rename = action === 'rename'
    return (
      <Modal key={action} title={tr(rename ? '도안 이름 변경' : '도안을 삭제할까요?')} close={cancel}>
        <form
          onSubmit={(e) => {
            e.preventDefault()
            const title = String(new FormData(e.currentTarget).get('title') ?? '').trim()
            if (rename && !title) return fail(tr('도안 이름을 입력하세요.'))
            if (rename && title === book.title) return cancel()
            void changeBook(book, action, title)
          }}
        >
          {rename ? (
            <label>
              {tr('도안 이름')}
              <input
                name="title"
                data-initial-focus
                required
                defaultValue={book.title}
                onFocus={(e) => e.target.select()}
              />
            </label>
          ) : (
            <p>
              “{book.title}
              {tr(
                '”의 저장된 사본, 진행 기록, 필기가 이 브라우저에서 삭제됩니다. 기기의 원본 파일은 유지됩니다.',
              )}
            </p>
          )}
          {error && (
            <p role="alert" className="danger">
              {error}
            </p>
          )}
          <footer>
            <button
              type="button"
              data-initial-focus={rename ? undefined : true}
              disabled={waiting}
              onClick={cancel}
            >
              {tr('취소')}
            </button>
            <button className="primary" disabled={waiting}>
              {tr(rename ? '저장' : '삭제')}
            </button>
          </footer>
        </form>
      </Modal>
    )
  }
  const moving = target?.action === 'move' ? target.book : undefined
  if (form)
    return (
      <Modal key={form} title={tr(titles[form])} close={cancel}>
        <form
          onSubmit={(e) => {
            e.preventDefault()
            const name = String(new FormData(e.currentTarget).get('folder') ?? '').trim()
            if (newTarget && (!name || folders.includes(name)))
              return fail(name ? tr('이미 있는 폴더 이름이에요.') : tr('폴더 이름을 입력하세요.'))
            if (form === 'move') void apply({ kind: 'move', ids: moving ? [moving.id] : selected!, name })
            else if (form === 'remove') void apply({ kind: 'remove', from: filter! })
            else if (form === 'rename') void apply({ kind: 'rename', from: filter!, name })
            else void apply({ kind: 'create', name })
          }}
        >
          {form === 'remove' ? (
            <p className="info">
              ‘{filter}
              {tr('’ 폴더를 삭제할까요? 도안')} {counts.get(filter!) ?? 0}
              {tr('개와 작업 기록은 미분류에 그대로 남아요.')}
            </p>
          ) : form === 'move' && !single ? (
            <>
              <label>
                {moving ? (
                  <span className="shelfMovingTitle">{moving.title}</span>
                ) : (
                  <span>
                    {tr('도안')} {selected!.length}
                    {tr('개를 옮길 폴더')}
                  </span>
                )}
                {newTarget ? (
                  <input
                    name="folder"
                    aria-label={tr('새 폴더 이름')}
                    maxLength={60}
                    required
                    placeholder={tr('새 폴더 이름')}
                  />
                ) : (
                  <select name="folder" aria-label={tr('이동할 폴더')} defaultValue={moving?.folder ?? ''}>
                    <option value="">{tr('미분류')}</option>
                    {folders.map((f) => (
                      <option key={f}>{f}</option>
                    ))}
                  </select>
                )}
              </label>
              <button
                type="button"
                className="soft"
                onClick={() => {
                  fail('')
                  setNewTarget(!newTarget)
                }}
              >
                {newTarget ? tr('기존 폴더 선택') : tr('새 폴더에 이동')}
              </button>
            </>
          ) : (
            <>
              <label>
                {tr('폴더 이름')}
                <input
                  name="folder"
                  data-initial-focus
                  required={!single}
                  maxLength={60}
                  list={single ? 'shelfNames' : undefined}
                  defaultValue={form === 'create' ? '' : (filter ?? '')}
                  placeholder={tr('예: 겨울 니트')}
                />
              </label>
              {single && (
                <>
                  <datalist id="shelfNames">
                    {folders.map((f) => (
                      <option key={f} value={f} />
                    ))}
                  </datalist>
                  <small>{tr('기존 폴더를 고르거나 새 이름을 입력하세요. 비우면 미분류로 옮겨요.')}</small>
                </>
              )}
            </>
          )}
          {error && (
            <p role="alert" className="danger">
              {error}
            </p>
          )}
          <footer>
            <button type="button" onClick={cancel}>
              {tr('취소')}
            </button>
            <button className="primary" disabled={waiting || !data}>
              {form === 'remove'
                ? tr('폴더 삭제')
                : form === 'create'
                  ? tr('만들기')
                  : form === 'move' && !single
                    ? tr('이동')
                    : tr('저장')}
            </button>
          </footer>
        </form>
      </Modal>
    )
  const categories: Category[] = selected ? [null, '', ...folders] : [null, cloudFolder, '', ...folders]
  if (details) return <WorkActions {...work} choice={details} back={() => showDetails(undefined)} />
  const caption = (name: Category) =>
    name === cloudFolder ? tr('클라우드 백업') : name === null ? tr('전체 도안') : name || tr('미분류')
  const count = (name: string | null) => (name === null ? books.length : (counts.get(name) ?? 0))
  const folderActions = (
    <>
      {!!filter && !selected && (
        <>
          <Icon icon={Pencil} label={tr('폴더 이름 변경')} size={16} onClick={() => openForm('rename')} />
          <Icon icon={Trash2} label={tr('폴더 삭제')} size={16} onClick={() => openForm('remove')} />
        </>
      )}
      {!selected && <Icon icon={FolderPlus} label={tr('새 폴더')} onClick={() => openForm('create')} />}
    </>
  )
  return (
    <Modal
      key="shelf"
      title={tr('내 도안')}
      close={() => {
        if (menu) return dismiss()
        if (!waiting) close()
      }}
      actions={
        !cloud && (
          <div className="shelfActions" inert={waiting}>
            <button
              className="soft"
              aria-pressed={!!selected}
              onClick={() => {
                select(selected ? null : [])
                report('')
              }}
            >
              {selected ? tr('선택 취소') : tr('선택')}
            </button>
            {!selected && (
              <button className="primary" onClick={() => add(filter || undefined)}>
                <Plus size={17} />
                {tr('도안 추가')}
              </button>
            )}
          </div>
        )
      }
    >
      <div
        className="shelf"
        inert={waiting}
        data-dragging={drag ? '' : undefined}
        onPointerDownCapture={() => {
          skipClick.current = false
        }}
        onClickCapture={(e) => {
          if (skipClick.current && e.detail !== 0) {
            e.preventDefault()
            e.stopPropagation()
          }
        }}
      >
        {drag && (
          <div ref={chip} className="shelfDragChip" aria-hidden="true">
            <FolderInput size={18} />
            <span>{drag.label}</span>
          </div>
        )}
        <div className="shelfRail">
          <div className="shelfFolderTools">
            <b>{tr('폴더')}</b>
            <select
              aria-label={tr('폴더 선택')}
              value={categories.indexOf(category)}
              onChange={(e) => changeFilter(categories[+e.target.value])}
            >
              {categories.map((name, i) => (
                <option key={i} value={i}>
                  {name === cloudFolder ? '☁ ' + caption(name) : caption(name) + ' (' + count(name) + ')'}
                </option>
              ))}
            </select>
            {!cloud && folderActions}
          </div>
          <div className="shelfFolders">
            {categories.map((name) => (
              <button
                key={name === cloudFolder ? 'cloud' : JSON.stringify(name)}
                data-drop-folder={typeof name === 'string' ? name : undefined}
                aria-pressed={category === name}
                title={caption(name)}
                onClick={() => changeFilter(name)}
              >
                {name === cloudFolder ? (
                  <Cloud size={17} />
                ) : name === null ? (
                  <Layers size={17} />
                ) : name ? (
                  <Folder size={17} />
                ) : (
                  <Inbox size={17} />
                )}
                <span>{caption(name)}</span>
                {name !== cloudFolder && <small>{count(name)}</small>}
              </button>
            ))}
          </div>
        </div>
        <div className="shelfMain">
          {(!cloud || sync) && (
            <div className="shelfSearch">
              <div>
                <Search size={17} />
                <input
                  type="search"
                  aria-label={tr('도안 검색')}
                  placeholder={cloud ? tr('도안 이름 검색') : tr('도안 이름, 실, 바늘 검색')}
                  value={query}
                  onChange={(e) => {
                    search(e.target.value)
                    report('')
                  }}
                />
              </div>
              {!cloud && (
                <select
                  aria-label={tr('도안 정렬')}
                  value={order}
                  onChange={(e) => {
                    sort(e.target.value)
                    saveLibrarySort(e.target.value).catch(() => report(tr('이번에만 정렬을 적용했어요.')))
                  }}
                >
                  <option value="recent">{tr('최근 작업순')}</option>
                  <option value="title">{tr('이름순')}</option>
                </select>
              )}
            </div>
          )}
          {!cloud && (
            <div className="shelfFilters" role="group" aria-label={tr('작품 상태 필터')}>
              {(['all', ...projectStates] as const).map((state) => (
                <button
                  key={state}
                  aria-pressed={stateFilter === state}
                  onClick={() => {
                    setStateFilter(state)
                    report('')
                  }}
                >
                  {state === 'all' ? tr('전체') : tr(stateNames[state])}
                </button>
              ))}
              <button
                className="favoritesOnly"
                title={tr('즐겨찾기만 보기')}
                aria-label={tr('즐겨찾기만 보기')}
                aria-pressed={starredOnly}
                onClick={() => {
                  setStarredOnly(!starredOnly)
                  report('')
                }}
              >
                <Star size={16} fill={starredOnly ? 'currentColor' : 'none'} />
                <span>{tr('즐겨찾기')}</span>
              </button>
            </div>
          )}
          {selected ? (
            <div className="shelfSelection">
              <button
                className="link"
                disabled={!matches.length}
                onClick={() =>
                  select(
                    all
                      ? selected.filter((id) => !matches.includes(id))
                      : [...new Set([...selected, ...matches])],
                  )
                }
              >
                {all ? tr('전체 해제') : tr('전체 선택')}
              </button>
              <b>
                {selected.length}
                {tr('개 선택')}
              </b>
              <select
                aria-label={tr('선택한 도안 상태 변경')}
                value=""
                disabled={!selected.length}
                onChange={(e) => void mark(selected, { projectState: e.target.value as ProjectState })}
              >
                <option value="" disabled>
                  {tr('상태 변경')}
                </option>
                {stateOptions()}
              </select>
              <button className="primary" disabled={!selected.length} onClick={() => openForm('move')}>
                <FolderInput size={17} />
                {tr('폴더 이동')}
              </button>
            </div>
          ) : (
            notice && (
              <small className="shelfNotice" role="status">
                {notice}
              </small>
            )
          )}
          {error && (
            <p role="alert" className="danger">
              {error}
            </p>
          )}
          <div className="shelfGrid" ref={grid}>
            {data && sync && (
              <DriveWorks {...work} visible={cloud} books={books} query={query} select={showDetails} />
            )}
            {cloud && !sync && (
              <div className="shelfEmpty">
                <Cloud size={28} />
                {tr('자동 동기화에서 Google Drive에 연결하고 저장 폴더를 선택하세요.')}
                <button className="soft" onClick={drive}>
                  {tr('자동 동기화')}
                </button>
              </div>
            )}
            {visible.map((book) => {
              const { project, review } = projectFor(book)
              const active = current.id === book.id
              const checked = selected?.includes(book.id)
              const { done } = rowProgress(book)
              const state = book.projectState ?? 'knitting'
              return (
                <div
                  className="shelfEntry"
                  key={book.id}
                  onContextMenu={(e) => {
                    e.preventDefault()
                    if (selected || drag || skipClick.current) return
                    const trigger = e.currentTarget.querySelector<HTMLElement>('.shelfCard')!
                    const rect = trigger.getBoundingClientRect()
                    setMenu({
                      book,
                      trigger,
                      x: e.clientX || rect.left + 12,
                      y: e.clientY || rect.top + 16,
                    })
                  }}
                  data-moving={drag?.ids.includes(book.id) ? '' : undefined}
                >
                  <button
                    className="libraryItem shelfCard"
                    onPointerDown={(e) => start(e, book, selected)}
                    onKeyDown={(e) => {
                      if (selected || !(e.key === 'ContextMenu' || (e.shiftKey && e.key === 'F10'))) return
                      e.preventDefault()
                      const trigger = e.currentTarget
                      const rect = trigger.getBoundingClientRect()
                      setMenu({ book, trigger, x: rect.left + 12, y: rect.top + 16 })
                    }}
                    title={book.title}
                    aria-current={active ? 'true' : undefined}
                    aria-pressed={checked}
                    onClick={() =>
                      selected
                        ? select(checked ? selected.filter((id) => id !== book.id) : [...selected, book.id])
                        : openBook(book)
                    }
                  >
                    <Cover book={book} cache={cache} />
                    {selected ? (
                      <i className="shelfCheck">{checked && <Check size={16} />}</i>
                    ) : (
                      active && <i className="shelfCurrent">{tr('열어 둔 도안')}</i>
                    )}
                    <b>{book.title}</b>
                    <small>
                      {review
                        ? tr('새 기록 확인')
                        : sync?.enabled(book.id)
                          ? 'Drive'
                          : tr(labels[book.kind])}{' '}
                      ·{' '}
                      {book.kind === 'text'
                        ? book.pieces[book.active].name
                        : book.page + 1 + ' / ' + book.pages + tr('쪽')}
                    </small>
                    <small>
                      {done}
                      {tr('단 완료')}
                      {book.folder && ' · ' + book.folder}
                    </small>
                  </button>
                  {!selected && (
                    <>
                      <button
                        className="workActions"
                        onClick={() => showDetails({ local: book, project })}
                        aria-label={book.title + ' ' + tr('작품 관리')}
                      >
                        {review ? tr('비교') : tr('작품 관리')}
                      </button>
                      <Icon
                        className="shelfMore"
                        icon={Ellipsis}
                        label={tr('{0} 도안 메뉴', book.title)}
                        aria-haspopup="menu"
                        aria-expanded={menu?.book.id === book.id}
                        onClick={(e) => {
                          const trigger = e.currentTarget
                          if (menu?.trigger === trigger) return dismiss()
                          const rect = trigger.getBoundingClientRect()
                          setMenu({ book, trigger, x: rect.left, y: rect.bottom + 3, fromButton: true })
                        }}
                      />
                      <button
                        className="shelfStar"
                        title={book.favorite ? tr('즐겨찾기 해제') : tr('즐겨찾기 추가')}
                        aria-label={book.title + ' ' + tr('즐겨찾기')}
                        aria-pressed={!!book.favorite}
                        onClick={() => void mark([book.id], { favorite: !book.favorite })}
                      >
                        <Star size={18} fill={book.favorite ? 'currentColor' : 'none'} />
                      </button>
                      <label className="shelfState" data-state={state}>
                        <span>{tr(stateNames[state])}</span>
                        <ChevronDown size={16} />
                        <select
                          aria-label={book.title + ' ' + tr('작품 상태')}
                          value={state}
                          onChange={(e) =>
                            void mark([book.id], { projectState: e.target.value as ProjectState })
                          }
                        >
                          {stateOptions()}
                        </select>
                      </label>
                    </>
                  )}
                </div>
              )
            })}
            {!cloud && !visible.length && !error && (
              <div className="shelfEmpty">
                <BookOpen size={28} />
                {!data
                  ? tr('도안을 불러오는 중…')
                  : query.trim() || starredOnly || stateFilter !== 'all'
                    ? tr('일치하는 도안이 없어요.')
                    : tr('아직 이곳에 도안이 없어요.')}
                {data && !query.trim() && !starredOnly && stateFilter === 'all' && filter && !selected && (
                  <small>{tr('도안을 추가하거나 전체 도안에서 선택해 옮겨 보세요.')}</small>
                )}
              </div>
            )}
          </div>
        </div>
        <a
          className="shelfProfile"
          href="./tools/profile/"
          target="_blank"
          rel="noopener"
          draggable={false}
        >
          <img alt="" src="./profile-swatch.svg" width="64" height="60" draggable={false} />
          <span>
            <b>{tr('나만의 뜨개 프로필')}</b>
            <small>{tr('좋아하는 실과 바늘, 직접 그린 배색 무늬로 나를 소개해 보세요.')}</small>
          </span>
          <strong>
            {tr('프로필 만들기')} <ArrowUpRight size={16} aria-label={tr('새 창에서 열기')} />
          </strong>
        </a>
      </div>
      {menu && <ShelfMenu anchor={menu} dismiss={dismiss} pick={menuAction} />}
    </Modal>
  )
}
