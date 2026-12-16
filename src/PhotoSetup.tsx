import { useEffect, useRef, useState, type PointerEvent } from 'react'
import { ArrowDown, ArrowUp, Crop, ImagePlus, RotateCw, Trash2, Undo2 } from 'lucide-react'
import { tr } from './i18n'
import { Icon, Modal } from './ui'
import { clamp, type Box } from './model'
import { drawPhoto, fullPage, isPhotoFile, photoDraft, rotatePage, type PhotoPage } from './photoPages'
import './photoSetup.css'

// Decode large camera photos sequentially, even on a small phone.
let queue = Promise.resolve()
function Preview({ page, large = false }: { page: PhotoPage; large?: boolean }) {
  const node = useRef<HTMLCanvasElement>(null)
  const [failed, fail] = useState(false)
  const crop = large ? null : page.crop
  useEffect(() => {
    let closed = false
    const canvas = node.current!
    const draft = { ...page, crop: crop ?? fullPage() }
    queue = queue.then(async () => {
      if (closed) return
      try {
        await drawPhoto(draft, canvas, large ? 1600 : 220)
        if (!closed) fail(false)
      } catch {
        if (!closed) fail(true)
      }
    })
    return () => {
      closed = true
    }
  }, [page.file, page.turn, crop, large])
  return (
    <>
      <canvas hidden={failed} ref={node} width={1} height={1} />
      {failed && <small role="alert">{tr('사진을 열 수 없어요.')}</small>}
    </>
  )
}

type Corner = 'nw' | 'ne' | 'se' | 'sw' | 'move'
function adjust(start: Box, corner: Corner, dx: number, dy: number): Box {
  const [x, y, w, h] = start
  if (corner === 'move') return [clamp(x + dx, 0, 1 - w), clamp(y + dy, 0, 1 - h), w, h]
  const left = corner.endsWith('w') ? clamp(x + dx, 0, x + w - 0.08) : x
  const right = corner.endsWith('e') ? clamp(x + w + dx, x + 0.08, 1) : x + w
  const top = corner.startsWith('n') ? clamp(y + dy, 0, y + h - 0.08) : y
  const bottom = corner.startsWith('s') ? clamp(y + h + dy, y + 0.08, 1) : y + h
  return [left, top, right - left, bottom - top]
}
function PageEditor({
  initial,
  close,
  save,
}: {
  initial: PhotoPage
  close: () => void
  save: (p: PhotoPage) => void
}) {
  const [page, set] = useState(initial)
  const drag = useRef<{ id: number; corner: Corner; x: number; y: number; box: Box; rect: DOMRect } | null>(
    null,
  )
  const [x, y, w, h] = page.crop
  function start(e: PointerEvent<HTMLElement>, corner: Corner) {
    if (drag.current || e.button !== 0) return
    e.preventDefault()
    e.stopPropagation()
    e.currentTarget.setPointerCapture(e.pointerId)
    drag.current = {
      id: e.pointerId,
      corner,
      x: e.clientX,
      y: e.clientY,
      box: page.crop,
      rect: e.currentTarget.closest('.photoCrop')!.getBoundingClientRect(),
    }
  }
  return (
    <Modal title={tr('사진 편집')} close={close} wide>
      <small>{tr('네 귀퉁이를 끌어 도안만 남겨 보세요.')}</small>
      <div className="photoStage">
        <div
          className="photoCrop"
          onPointerMove={(e) => {
            const d = drag.current
            if (d?.id !== e.pointerId) return
            const crop = adjust(
              d.box,
              d.corner,
              (e.clientX - d.x) / d.rect.width,
              (e.clientY - d.y) / d.rect.height,
            )
            set((prev) => ({ ...prev, crop }))
          }}
          onLostPointerCapture={() => {
            drag.current = null
          }}
        >
          <Preview page={page} large />
          <div
            className="cropBox"
            style={{ left: x * 100 + '%', top: y * 100 + '%', width: w * 100 + '%', height: h * 100 + '%' }}
            onPointerDown={(e) => start(e, 'move')}
          >
            {(['nw', 'ne', 'se', 'sw'] as const).map((corner, i) => (
              <button
                type="button"
                key={corner}
                className={corner}
                aria-label={tr(['왼쪽 위', '오른쪽 위', '오른쪽 아래', '왼쪽 아래'][i])}
                onPointerDown={(e) => start(e, corner)}
                onKeyDown={(e) => {
                  const dx = Number(e.key === 'ArrowRight') - Number(e.key === 'ArrowLeft')
                  const dy = Number(e.key === 'ArrowDown') - Number(e.key === 'ArrowUp')
                  if (dx || dy) {
                    e.preventDefault()
                    set({ ...page, crop: adjust(page.crop, corner, dx / 100, dy / 100) })
                  }
                }}
              />
            ))}
          </div>
        </div>
      </div>
      <div className="photoTools">
        <button className="soft" onClick={() => set(rotatePage)}>
          <RotateCw size={16} />
          {tr('90° 회전')}
        </button>
        <button className="soft" onClick={() => set({ ...page, turn: 0, crop: fullPage() })}>
          <Undo2 size={16} />
          {tr('원본으로')}
        </button>
      </div>
      <footer>
        <button onClick={close}>{tr('취소')}</button>
        <button className="primary" onClick={() => save(page)}>
          {tr('적용')}
        </button>
      </footer>
    </Modal>
  )
}

type Props = {
  files: File[]
  busy: boolean
  close: () => void
  save: (title: string, pages: PhotoPage[]) => void
}
export function PhotoSetup({ files, busy, close, save }: Props) {
  const [pages, list] = useState(() => files.map(photoDraft))
  const [title, rename] = useState(() => files[0]?.name.replace(/\.[^.]+$/, '') || tr('새 도안'))
  const [edit, select] = useState<PhotoPage>()
  const input = useRef<HTMLInputElement>(null)
  const [warning, warn] = useState('')
  function add(files: File[]) {
    if (!files.every(isPhotoFile)) {
      warn(tr('JPG와 PNG 사진만 함께 묶을 수 있어요.'))
      return
    }
    warn('')
    list([...pages, ...files.map(photoDraft)])
  }
  function move(i: number, step: number) {
    const next = pages.slice()
    next.splice(i + step, 0, ...next.splice(i, 1))
    list(next)
  }
  if (edit)
    return (
      <PageEditor
        initial={edit}
        close={() => select(undefined)}
        save={(p) => {
          list(pages.map((photo) => (photo.id === p.id ? p : photo)))
          select(undefined)
        }}
      />
    )
  return (
    <Modal title={tr('사진으로 도안 만들기')} close={close} wide>
      <form
        className="photoSetup"
        onSubmit={(e) => {
          e.preventDefault()
          if (pages.length && title.trim() && !busy) save(title.trim(), pages)
        }}
        onDrop={(e) => {
          e.preventDefault()
          e.stopPropagation()
          if (!busy) add(Array.from(e.dataTransfer.files))
        }}
      >
        <label>
          {tr('도안 이름')}
          <input value={title} disabled={busy} onChange={(e) => rename(e.target.value)} required />
        </label>
        <div className="spread">
          <b>{tr('총 {0}쪽', pages.length)}</b>
          <button type="button" className="link" disabled={busy} onClick={() => input.current?.click()}>
            <ImagePlus size={16} />
            {tr('사진 추가')}
          </button>
          <input
            ref={input}
            type="file"
            accept="image/jpeg,image/png"
            multiple
            hidden
            aria-label={tr('사진 추가')}
            onChange={(e) => {
              add(Array.from(e.target.files ?? []))
              e.target.value = ''
            }}
          />
        </div>
        <small>{tr('화살표로 순서를 바꾸고 사진을 눌러 회전하거나 잘라 보세요.')}</small>
        <ol className="photoOrder">
          {pages.map((p, i) => (
            <li key={p.id}>
              <button
                type="button"
                className="photoThumb"
                disabled={busy}
                aria-label={tr('사진 편집') + ' · ' + tr('{0}쪽', i + 1)}
                onClick={() => select(p)}
              >
                <Preview page={p} />
                <Crop size={16} />
              </button>
              <div>
                <b>{tr('{0}쪽', i + 1)}</b>
                <small title={p.file.name}>{p.file.name}</small>
              </div>
              <div className="photoMoves">
                <Icon
                  label={tr('앞으로 이동')}
                  icon={ArrowUp}
                  disabled={busy || !i}
                  onClick={() => move(i, -1)}
                />
                <Icon
                  label={tr('뒤로 이동')}
                  icon={ArrowDown}
                  disabled={busy || i === pages.length - 1}
                  onClick={() => move(i, 1)}
                />
                <Icon
                  label={tr('사진 빼기')}
                  icon={Trash2}
                  disabled={busy}
                  onClick={() => list(pages.filter((photo) => photo.id !== p.id))}
                />
              </div>
            </li>
          ))}
        </ol>
        {warning && <small role="alert">{warning}</small>}
        <footer>
          <button type="button" onClick={close} disabled={busy}>
            {tr('취소')}
          </button>
          <button className="primary" disabled={!title.trim() || !pages.length || busy}>
            {tr('도안 열기')}
          </button>
        </footer>
      </form>
    </Modal>
  )
}
