import { useState } from 'react'
import { tr } from './i18n'
import { hasSizeList, sizeName, validSize, type SizeChoice } from './patternSize'
import type { Book } from './model'
import type { SizeList } from './pdfSizes'
import { inspectFile } from './render'
import { fileFor } from './storage'
import { Modal } from './ui'
import './patternSize.css'

export function SizeLabel({ choice }: { choice: SizeChoice }) {
  return (
    <span className="sizeLabel">
      <bdi>{sizeName(choice)}</bdi>
      {choice.position !== undefined && <span> · {tr('{0}번째', choice.position)}</span>}
    </span>
  )
}

type Props = {
  book: Book
  importing?: boolean
  sizes?: SizeList
  busy?: boolean
  draft?: boolean
  close: () => void
  save: (title: string, size?: SizeChoice) => void
}

export function PatternSizeDialog({ book, importing, sizes, busy, close, save, draft }: Props) {
  const saved = book.sizeChoice
  const [title, setTitle] = useState(book.title)
  const [text, setText] = useState(saved ? sizeName(saved) : '')
  const [order, setOrder] = useState(String(saved?.position ?? ''))
  const [searching, setSearching] = useState(false)
  const [found, setFound] = useState<SizeList | null | undefined>(sizes)
  // Never infer a position from an older, possibly incomplete list.
  const labels = found?.labels ?? (hasSizeList(saved) ? saved.labels : undefined)
  const [highlight, setHighlight] = useState(saved?.highlight !== false)
  const [manual, setManual] = useState(!labels && !importing)
  const [selected, pick] = useState(saved?.index ?? -1)
  const label = text.trim()
  const invalid = manual && !!order && (!/^\d{1,5}$/.test(order) || !Number(order))
  const choice = manual
    ? label || order
      ? { labels: [label], index: 0, position: order ? Number(order) : undefined }
      : undefined
    : labels && selected >= 0
      ? { labels, index: selected, position: selected + 1, highlight }
      : undefined
  const ready =
    !busy && !searching && !!title.trim() && !invalid && (choice ? validSize(choice) : importing)
  async function findInBook() {
    setSearching(true)
    try {
      const file = await fileFor(book.id)
      const list = file && (await inspectFile(file, true, true)).sizes
      setFound(list ?? null)
      if (list) {
        pick(-1)
        setManual(false)
      }
    } catch {
      setFound(null)
    } finally {
      setSearching(false)
    }
  }
  return (
    <Modal
      title={importing ? tr('새 도안') : tr('내 사이즈')}
      close={close}
      actions={
        importing ? (
          <small>PDF · {tr('{0}쪽', book.pages)}</small>
        ) : (
          book.kind === 'pdf' &&
          !labels &&
          found !== null && (
            <button type="button" className="link" disabled={searching} onClick={findInBook}>
              {searching ? tr('찾는 중…') : tr('PDF에서 찾기')}
            </button>
          )
        )
      }
    >
      <form
        className="sizeForm"
        onSubmit={(e) => {
          e.preventDefault()
          if (ready) save(title.trim(), choice)
        }}
      >
        {importing && (
          <>
            {book.folder && (
              <small>
                {tr('저장할 폴더 ·')} {book.folder}
              </small>
            )}
            <label>
              {tr('도안 이름')}
              <input name="title" required value={title} onChange={(e) => setTitle(e.target.value)} />
            </label>
          </>
        )}
        {(importing || labels) && (
          <div className="spread sizeHeading">
            <b>
              {importing ? tr('내 사이즈') : tr('사이즈 순서')}
              {importing && <small> · {tr('선택 사항')}</small>}
            </b>
            {labels ? (
              <button type="button" className="link" onClick={() => setManual(!manual)}>
                {manual ? tr('목록에서 선택') : tr('직접 입력')}
              </button>
            ) : !manual ? (
              <button type="button" className="link" onClick={() => setManual(true)}>
                {tr('직접 입력')}
              </button>
            ) : null}
          </div>
        )}
        {!manual && !labels ? null : !manual && labels ? (
          <>
            <div className="sizeOptions" role="group" aria-label={tr('내 사이즈')}>
              {labels.map((s, i) => (
                <button
                  key={s}
                  type="button"
                  aria-pressed={selected === i}
                  onClick={() => pick(selected === i ? -1 : i)}
                >
                  <b>{s}</b>
                  <small>{tr('{0}번째', i + 1)}</small>
                </button>
              ))}
            </div>
            {found && (
              <small>{tr('{0}쪽에서 찾았어요. 원문과 순서가 맞는지 확인해 주세요.', found.page)}</small>
            )}
            <label className="sizeToggle">
              <input type="checkbox" checked={highlight} onChange={(e) => setHighlight(e.target.checked)} />
              <span>{tr('PDF에서 내 사이즈 강조')}</span>
            </label>
          </>
        ) : (
          <>
            <div className="fields">
              <label>
                {tr('이 도안에서 뜰 사이즈')}
                <input
                  data-initial-focus={!importing || undefined}
                  value={text}
                  maxLength={24}
                  placeholder="M"
                  onChange={(e) => setText(e.target.value)}
                />
              </label>
              <label>
                {tr('사이즈 순서')}
                <input
                  inputMode="numeric"
                  placeholder={tr('선택')}
                  aria-invalid={invalid}
                  value={order}
                  onChange={(e) => setOrder(e.target.value.normalize('NFKC').trim())}
                />
              </label>
            </div>
            {invalid ? (
              <small role="alert" className="danger">
                {tr('순서는 1부터 99999까지 정수로 입력하세요.')}
              </small>
            ) : order && !label ? (
              <small>{tr('사이즈 이름도 입력해 주세요.')}</small>
            ) : (
              <p className="info">
                {found === null
                  ? tr('사이즈 목록을 찾지 못했어요. 직접 입력해 주세요.')
                  : importing && !sizes
                    ? tr('사이즈 목록을 찾지 못했어요. 직접 입력하거나 비워 두세요.')
                    : tr('도안에 XS (S) M (L) 순으로 적혀 있다면 M은 3번째예요.')}
              </p>
            )}
          </>
        )}
        <footer>
          {saved && (
            <button type="button" className="link" onClick={() => save(book.title)}>
              {tr('선택 해제')}
            </button>
          )}
          <button type="button" onClick={close}>
            {tr('취소')}
          </button>
          <button
            type="submit"
            className="primary"
            disabled={!ready}
            data-initial-focus={importing || undefined}
          >
            {importing ? tr('도안 열기') : draft ? tr('적용') : tr('저장')}
          </button>
        </footer>
      </form>
    </Modal>
  )
}
