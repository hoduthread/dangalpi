import { ArrowRight, Bookmark, Orbit, PanelsTopLeft, StickyNote } from 'lucide-react'
import { useEffect, useRef } from 'react'
import { tr } from './i18n'
import type { Book } from './model'
import { observePagePreviews } from './render'
import { Modal } from './ui'
import { places } from './places'

export function PageBrowser({
  book,
  close,
  go,
  referencePage,
  portal = false,
}: {
  book: Book
  close: () => void
  go: (page: number) => void
  referencePage?: number
  portal?: boolean
}) {
  const selected = referencePage ?? book.page
  const grid = useRef<HTMLDivElement>(null)
  useEffect(() => observePagePreviews(book, grid.current!), [book.id, book.kind, book.pages])

  function select(page: number) {
    if (!Number.isInteger(page) || page < 0 || page >= book.pages) return
    if (portal) return go(page)
    if (referencePage !== undefined || page !== book.page) go(page)
    close()
  }

  const pages = Array.from({ length: book.pages }, () => ({
    notes: 0,
    titles: [] as string[],
    pins: [] as string[],
    refs: [] as string[],
    portals: [] as string[],
  }))
  for (const link of book.portals ?? []) {
    pages[link.from.page]?.portals.push(link.name)
    if (link.to.page !== link.from.page) pages[link.to.page]?.portals.push(link.name)
  }
  for (const pin of places(book, 'pin')) pages[pin.page]?.pins.push(pin.name || tr('책갈피'))
  for (const ref of places(book, 'reference')) pages[ref.page]?.refs.push(ref.name || tr('참고 자료'))
  if (!book.hideStickies) {
    for (const note of book.stickies ?? []) if (pages[note.page]) pages[note.page].notes++
  }
  for (const region of book.regions) pages[region.page]?.titles.push(region.title)

  return (
    <Modal
      wide
      title={tr(
        portal
          ? '포탈로 연결할 쪽 선택'
          : referencePage === undefined
            ? '페이지 미리보기'
            : '함께 볼 쪽 선택',
      )}
      close={close}
      actions={
        book.pages > 1 && (
          <form
            className="pageJump"
            onSubmit={(e) => {
              e.preventDefault()
              select(Number(new FormData(e.currentTarget).get('page')) - 1)
            }}
          >
            <label htmlFor="pageNumber">{tr('쪽 번호')}</label>
            <input
              id="pageNumber"
              type="number"
              name="page"
              required
              inputMode="numeric"
              min={1}
              max={book.pages}
              defaultValue={selected + 1}
              aria-label={tr('쪽 번호')}
              onFocus={(e) => e.target.select()}
            />
            <span>/ {book.pages}</span>
            <button className="soft" type="submit" aria-label={tr('쪽 이동')} title={tr('쪽 이동')}>
              <ArrowRight size={16} />
            </button>
          </form>
        )
      }
    >
      <div className="pageGrid" ref={grid}>
        {pages.map(({ notes, titles, pins, refs, portals }, page) => {
          const current = page === selected
          const description = [
            titles.join(' · '),
            ...pins,
            ...refs,
            ...portals,
            notes > 0 && tr('붙임 메모 {0}개', notes),
          ]
            .filter(Boolean)
            .join(', ')
          return (
            <button
              key={page}
              className="pageCard"
              aria-current={current ? 'page' : undefined}
              data-initial-focus={current || undefined}
              onClick={() => select(page)}
              aria-label={tr('{0}쪽', page + 1)}
              aria-description={description || undefined}
            >
              <span className="pageThumb" data-page={page} aria-hidden="true" />
              <span className="pageCaption">
                {tr('{0}쪽', page + 1)}
                {portals.length > 0 && (
                  <span className="pageBookmark" title={portals.join(' · ')}>
                    <Orbit size={16} />
                  </span>
                )}
                {pins.length > 0 && (
                  <span className="pageBookmark" title={pins.join(' · ')}>
                    <Bookmark size={16} fill="currentColor" />
                    {pins.length > 1 && pins.length}
                  </span>
                )}
                {refs.length > 0 && (
                  <span className="pageBookmark" title={refs.join(' · ')}>
                    <PanelsTopLeft size={16} />
                    {refs.length > 1 && refs.length}
                  </span>
                )}
                {notes > 0 && (
                  <span className="pageNotes" title={tr('붙임 메모 {0}개', notes)}>
                    <StickyNote size={16} />
                    {notes}
                  </span>
                )}
              </span>
              {titles.length > 0 && (
                <span className="pageTitles" title={titles.join(' · ')}>
                  {titles.join(' · ')}
                </span>
              )}
            </button>
          )
        })}
      </div>
    </Modal>
  )
}
