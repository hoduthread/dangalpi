import { useEffect, useState } from 'react'
import { Image, Share2 } from 'lucide-react'
import { calendarTime, rowTotal, type ProjectDay } from './calendar'
import { tr } from './i18n'
import { logDay } from './log'
import { photoFor } from './storage'
import { Photo } from './WorkPhotos'
import { Modal } from './ui'
import './recordCard.css'

import { cardCredit, swatch, SaveImage, type CardFile } from './CardExport'

export function CardButton({ open }: { open: () => void }) {
  return (
    <button className="link cardButton" onClick={open}>
      <Image size={16} />
      {tr('기록 카드')}
    </button>
  )
}

// Only these display values, never a Book, original file, or log text, enter the renderer.
async function renderCard(title: string, date: string, rows: string, time: string, photo: string) {
  const canvas = document.createElement('canvas')
  canvas.width = 1080
  canvas.height = 1350
  const ctx = canvas.getContext('2d')!
  await document.fonts.ready
  const ink = '#323b33',
    accent = '#b5482a'
  function text(
    value: string,
    x: number,
    y: number,
    size: number,
    width: number,
    weight = 700,
    color = ink,
  ) {
    ctx.fillStyle = color
    ctx.font = weight + ' ' + size + 'px Pretendard, sans-serif'
    while (ctx.measureText(value).width > width && size > 36) {
      size -= 2
      ctx.font = weight + ' ' + size + 'px Pretendard, sans-serif'
    }
    ctx.fillText(value, x, y, width)
  }
  ctx.fillStyle = '#fff9ed'
  ctx.fillRect(0, 0, 1080, 1350)
  ctx.strokeStyle = '#d7ab8e'
  ctx.lineWidth = 3
  ctx.setLineDash([11, 10])
  ctx.beginPath()
  ctx.roundRect(25, 25, 1030, 1300, 36)
  ctx.stroke()
  ctx.setLineDash([])
  text('D A N G A L P I', 76, 117, 32, 390, 800, accent)
  ctx.textAlign = 'right'
  text(date, 1004, 117, 34, 530, 550)
  ctx.textAlign = 'left'
  text(title, 72, 244, 84, 936)
  ctx.save()
  ctx.beginPath()
  ctx.roundRect(72, 310, 936, 690, 38)
  ctx.clip()
  if (photo) {
    const file = await photoFor(photo)
    if (!file) throw Error()
    const bitmap = await createImageBitmap(file)
    try {
      const scale = Math.max(936 / bitmap.width, 690 / bitmap.height)
      const w = bitmap.width * scale,
        h = bitmap.height * scale
      ctx.imageSmoothingQuality = 'high'
      ctx.drawImage(bitmap, 540 - w / 2, 655 - h / 2, w, h)
    } finally {
      bitmap.close()
    }
  } else swatch(ctx)
  ctx.restore()
  ctx.textAlign = 'center'
  for (const [x, label, value] of [
    [302, tr('뜬 단수'), rows],
    [778, tr('작업 시간'), time],
  ] as const) {
    text(label, x, 1084, 34, 425, 550, '#6a6759')
    text(value, x, 1172, 67, 425)
  }
  ctx.fillStyle = '#decdb8'
  ctx.fillRect(539, 1048, 2, 138)
  text(cardCredit, 540, 1272, 32, 500, 550, accent)
  return new Promise<Blob>((resolve, reject) =>
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject()), 'image/png'),
  )
}

type Preview = CardFile & { title: string; photo: string }
function CardActions({ ready, fail }: { ready?: CardFile | false; fail: (message: string) => void }) {
  async function share(file: File) {
    try {
      await navigator.share({ files: [file] })
    } catch (e) {
      if (!(e instanceof Error && e.name === 'AbortError'))
        fail(tr('공유할 수 없어요. 이미지를 저장해 주세요.'))
    }
  }
  return (
    <div className="cardButtons">
      <SaveImage ready={ready} />
      {ready && navigator.canShare?.({ files: [ready.file] }) && (
        <button className="soft" onClick={() => void share(ready.file)}>
          <Share2 />
          {tr('공유하기')}
        </button>
      )}
    </div>
  )
}
export function RecordCard({ at, project, close }: { at: number; project: ProjectDay; close: () => void }) {
  const [photo, pick] = useState('')
  const [name, rename] = useState('')
  const [preview, setPreview] = useState<Preview>()
  const [error, fail] = useState('')
  const choices = [...new Set(project.entries.flatMap((e) => e.photos ?? []))]
  const title = name.trim() || tr('뜨개 기록')
  const date = logDay(at),
    rows = rowTotal(project.rows),
    time = calendarTime(project.ms, project.approximate)
  useEffect(() => {
    let active = true,
      url = ''
    setPreview(undefined)
    fail('')
    const timer = window.setTimeout(() => {
      void renderCard(title, date, rows, time, photo)
        .then((blob) => {
          if (!active) return
          url = URL.createObjectURL(blob)
          setPreview({ url, file: new File([blob], 'dangalpi.png', { type: blob.type }), title, photo })
        })
        .catch(() => {
          if (active) fail(tr('카드를 만들 수 없어요. 다시 시도하세요.'))
        })
    }, 100)
    return () => {
      active = false
      clearTimeout(timer)
      if (url) URL.revokeObjectURL(url)
    }
  }, [title, date, rows, time, photo])
  const ready = preview?.title === title && preview.photo === photo && preview
  return (
    <Modal title={tr('기록 카드')} close={close} wide>
      <div className="recordCard">
        <div className="cardPreview" aria-busy={!ready && !error}>
          {ready && <img alt={[title, date, rows, time].join(' · ')} src={ready.url} />}
        </div>
        <div className="cardOptions">
          <label>
            {tr('카드 제목')}
            <input
              maxLength={28}
              value={name}
              placeholder={tr('뜨개 기록')}
              onChange={(e) => rename(e.target.value)}
            />
          </label>
          <button className="link" onClick={() => rename(Array.from(project.title).slice(0, 28).join(''))}>
            {tr('작품명 넣기')}
          </button>
          {!!choices.length && (
            <div className="cardPhotos" role="group" aria-label={tr('작업 사진 선택')}>
              <button aria-pressed={!photo} onClick={() => pick('')}>
                {tr('사진 없이')}
              </button>
              {choices.map((id, i) => (
                <button
                  key={id}
                  aria-label={tr('사진 {0} 선택', i + 1)}
                  aria-pressed={photo === id}
                  onClick={() => pick(id)}
                >
                  <Photo id={id} />
                </button>
              ))}
            </div>
          )}
          <small>
            {tr('이날 기록한 사진 중 하나를 고를 수 있어요. 미리보기에 보이는 내용만 이미지로 만들어요.')}
          </small>
          {error && (
            <small role="alert" className="danger">
              {error}
            </small>
          )}
          <CardActions ready={ready} fail={fail} />
        </div>
      </div>
    </Modal>
  )
}
