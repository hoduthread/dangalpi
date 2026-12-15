import { useEffect, useRef, useState } from 'react'
import { Camera, ChevronLeft, ChevronRight, ImageOff, Images, Pencil, Plus, X } from 'lucide-react'
import { createPortal } from 'react-dom'
import { language, tr } from './i18n'
import { logDay, logTime, type LogEntry } from './log'
import { photoFor } from './storage'
import { compressPhoto, digest, type PhotoFiles } from './photos'
import { Modal, Icon } from './ui'
import './workPhotos.css'

export function Photo({ id, blob, full = false }: { id: string; blob?: Blob; full?: boolean }) {
  const [url, setUrl] = useState<string>()
  const [broken, fail] = useState(false)
  const host = useRef<HTMLSpanElement>(null)
  useEffect(() => {
    let cancelled = false,
      src = ''
    async function load() {
      try {
        const file = blob ?? (await photoFor(id))
        if (cancelled) return
        if (!file) throw Error()
        src = URL.createObjectURL(file)
        setUrl(src)
      } catch {
        if (!cancelled) fail(true)
      }
    }
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          observer.disconnect()
          void load()
        }
      },
      { rootMargin: '140px' },
    )
    observer.observe(host.current!)
    return () => {
      cancelled = true
      observer.disconnect()
      if (src) URL.revokeObjectURL(src)
    }
  }, [id, blob])
  return (
    <span ref={host} className={'workPhoto' + (full ? ' fullPhoto' : '')}>
      {broken ? (
        <span role="img" aria-label={tr('사진을 열 수 없어요.')}>
          <ImageOff />
        </span>
      ) : (
        url && (
          <img
            src={url}
            decoding="async"
            loading={full ? 'eager' : 'lazy'}
            alt={tr('작업 사진')}
            onError={() => fail(true)}
          />
        )
      )}
    </span>
  )
}

export type PhotoDraft = { ids: string[]; files: PhotoFiles }
export const emptyPhotos = (): PhotoDraft => ({ ids: [], files: new Map() })
// This is the size of this entry's attachments, not a prediction of added Drive usage.
function PhotoSize({ draft }: { draft: PhotoDraft }) {
  const [size, setSize] = useState<string>()
  useEffect(() => {
    let active = true
    setSize(undefined)
    async function measure() {
      const files = await Promise.all(draft.ids.map((id) => draft.files.get(id) ?? photoFor(id)))
      if (!active || files.some((file) => !file)) return
      const bytes = files.reduce((sum, file) => sum + file!.size, 0)
      const [unit, factor] =
        bytes >= 1e9
          ? (['GB', 1e9] as const)
          : bytes >= 1e6
            ? (['MB', 1e6] as const)
            : (['KB', 1e3] as const)
      setSize((bytes / factor).toLocaleString(language(), { maximumFractionDigits: 2 }) + ' ' + unit)
    }
    void measure().catch(() => {})
    return () => {
      active = false
    }
  }, [draft])
  return (
    <small className="photoSize" aria-live="polite">
      {size && <b>{tr('사진 {0}장 · 압축 후 약 {1}', draft.ids.length, size)}</b>}
      {tr('사진은 도안 백업에 포함돼요. Drive에 저장하면 내 Google 계정의 저장 공간을 사용해요.')}
    </small>
  )
}
export function PhotoPicker({
  draft,
  change,
  busy,
  processing,
}: {
  draft: PhotoDraft
  change: (draft: PhotoDraft) => void
  busy: boolean
  processing: (v: boolean) => void
}) {
  const input = useRef<HTMLInputElement>(null)
  const [message, say] = useState('')
  const [loading, load] = useState(false)
  async function add(files: File[]) {
    if (!files.length || busy) return
    load(true)
    processing(true)
    say('')
    const ids = [...draft.ids],
      pending = new Map(draft.files)
    let skipped = 0
    try {
      for (const file of files) {
        try {
          const jpeg = await compressPhoto(file)
          const sha = await digest(jpeg)
          if (ids.includes(sha)) {
            skipped++
            continue
          }
          ids.push(sha)
          pending.set(sha, jpeg)
        } catch {
          skipped++
        }
      }
      change({ ids, files: pending })
      if (skipped) say(tr('중복되거나 읽을 수 없는 사진 {0}장을 건너뛰었어요.', skipped))
    } finally {
      load(false)
      processing(false)
    }
  }
  return (
    <div className="photoPicker">
      <input
        type="file"
        hidden
        ref={input}
        aria-label={tr('작업 사진 선택')}
        multiple
        accept="image/*"
        onChange={(e) => {
          const files = Array.from(e.target.files ?? [])
          e.target.value = ''
          void add(files)
        }}
      />
      <div className="draftPhotos">
        {draft.ids.map((id, i) => (
          <div key={id}>
            <Photo id={id} blob={draft.files.get(id)} />
            <Icon
              icon={X}
              size={16}
              disabled={busy}
              label={tr('사진 {0} 빼기', i + 1)}
              onClick={() => {
                const files = new Map(draft.files)
                files.delete(id)
                change({ ids: draft.ids.filter((sha) => sha !== id), files })
                say('')
              }}
            />
          </div>
        ))}
        <button type="button" className="addPhoto" disabled={busy} onClick={() => input.current?.click()}>
          <Camera />
          {loading ? tr('압축 중…') : tr('사진 추가')}
        </button>
      </div>
      {message && (
        <p role="alert" className="danger">
          {message}
        </p>
      )}
      {draft.ids.length ? (
        <PhotoSize draft={draft} />
      ) : (
        <small>{tr('글 없이 사진만 남겨도 돼요. 사진은 이 기기에서 압축해요.')}</small>
      )}
    </div>
  )
}

type Shot = { id: string; entry: LogEntry }
function PhotoViewer({
  shots,
  start,
  title,
  close,
  edit,
}: {
  shots: Shot[]
  start: number
  title: string
  close: () => void
  edit?: (e: LogEntry) => void
}) {
  const [index, select] = useState(start)
  const { id, entry } = shots[index]
  useEffect(() => {
    function keys(e: KeyboardEvent) {
      if (e.key === 'ArrowLeft') select((n) => Math.max(0, n - 1))
      if (e.key === 'ArrowRight') select((n) => Math.min(shots.length - 1, n + 1))
    }
    window.addEventListener('keydown', keys)
    return () => window.removeEventListener('keydown', keys)
  }, [shots.length])
  return (
    <Modal
      title={title}
      close={close}
      wide
      actions={edit && <Icon icon={Pencil} label={tr('기록 수정')} onClick={() => edit(entry)} />}
    >
      <div className="photoViewer">
        <Photo id={id} key={id} full />
        <div className="spread">
          <Icon
            label={tr('이전 사진')}
            icon={ChevronLeft}
            disabled={index === 0}
            onClick={() => select(index - 1)}
          />
          <div aria-live="polite">
            <b>
              {logDay(entry.at)} · {logTime(entry.at)}
            </b>
            <small>
              {entry.part} · {index + 1} / {shots.length}
            </small>
          </div>
          <Icon
            label={tr('다음 사진')}
            icon={ChevronRight}
            disabled={index === shots.length - 1}
            onClick={() => select(index + 1)}
          />
        </div>
        {entry.text && <p>{entry.text}</p>}
      </div>
    </Modal>
  )
}

export function PhotoStrip({
  title,
  entries,
  gallery = false,
  edit,
}: {
  title: string
  entries: LogEntry[]
  gallery?: boolean
  edit?: (e: LogEntry) => void
}) {
  const [start, view] = useState<number>()
  const shots = entries.flatMap((entry) => entry.photos?.map((id) => ({ id, entry })) ?? [])
  if (!shots.length) return null
  return (
    <>
      <div className={gallery ? 'photoGrid' : 'photoStrip'}>
        {shots.map(({ id, entry }, i) => (
          <button
            type="button"
            key={id + '-' + i}
            aria-label={tr('사진 {0} 크게 보기', i + 1)}
            onClick={() => view(i)}
          >
            <Photo id={id} />
            {gallery && <small>{logDay(entry.at)}</small>}
          </button>
        ))}
      </div>
      {start !== undefined &&
        shots[start] &&
        createPortal(
          <PhotoViewer
            title={title}
            start={start}
            shots={shots}
            close={() => view(undefined)}
            edit={edit}
          />,
          document.body,
        )}
    </>
  )
}

export function PhotoGallery({
  title,
  entries,
  write,
}: {
  title: string
  entries: LogEntry[]
  write: (index?: number) => void
}) {
  const photos = entries.filter((e) => e.photos?.length).reverse()
  return (
    <div className="logGallery">
      <div className="logTop spread">
        <b>{title}</b>
        <button className="primary" onClick={() => write()}>
          <Plus />
          {tr('기록 남기기')}
        </button>
      </div>
      {photos.length ? (
        <PhotoStrip
          title={title}
          entries={photos}
          gallery
          edit={(entry) => write(entries.indexOf(entry))}
        />
      ) : (
        <div className="logEmpty">
          <Images size={28} />
          <b>{tr('아직 작업 사진이 없어요.')}</b>
          <p>{tr('기록에 사진을 붙이면 이 작품의 사진을 한곳에서 볼 수 있어요.')}</p>
          <button className="soft" onClick={() => write()}>
            <Camera />
            {tr('사진 추가')}
          </button>
        </div>
      )}
    </div>
  )
}
