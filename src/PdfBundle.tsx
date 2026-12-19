import { useState, useEffect } from 'react'
import { ArrowUp, ArrowDown, Trash2 } from 'lucide-react'
import { Modal, Icon } from './ui'
import { tr } from './i18n'
import { inspect } from './render'

export async function bundle(files: File[]) {
  if (files.length === 1) return files[0]
  // Keep vector artwork and text. Stable bytes let identical imports resume by digest.
  const { PDFDocument } = await import('pdf-lib')
  const out = await PDFDocument.create({ updateMetadata: false })
  for (const file of files) {
    const source = await PDFDocument.load(await file.arrayBuffer(), { updateMetadata: false })
    const pages = await out.copyPages(source, source.getPageIndices())
    pages.forEach((page) => out.addPage(page))
  }
  return new File([new Uint8Array(await out.save())], files[0].name, { type: 'application/pdf' })
}

export function PdfBundle({
  files,
  close,
  save,
  busy,
}: {
  files: File[]
  close: () => void
  save: (ordered: File[]) => void
  busy: boolean
}) {
  const [order, set] = useState(files)
  const [counts, update] = useState(new Map<File, number>())
  useEffect(() => {
    let stop = false
    void (async () => {
      for (const file of files) {
        const count = await inspect(file, true).catch(() => 0)
        if (stop) return
        update((old) => new Map(old).set(file, count))
      }
    })()
    return () => {
      stop = true
    }
  }, [files])
  function move(i: number, by: number) {
    const next = order.slice()
    next.splice(i + by, 0, ...next.splice(i, 1))
    set(next)
  }
  let start = 1
  return (
    <Modal
      title={tr('PDF 묶기')}
      close={() => {
        if (!busy) close()
      }}
    >
      <p>{tr('본문을 맨 위에 두세요. 이어지는 쪽 번호로 새 도안을 만들고 원본 파일은 그대로 둬요.')}</p>
      {order.map((f, i) => {
        const n = counts.get(f)
        const first = start
        start += n ?? NaN
        return (
          <div key={files.indexOf(f)} className="row rule" style={{ flexDirection: 'row' }}>
            <div style={{ flex: 1, minWidth: 0, overflowWrap: 'anywhere' }}>
              <b>{f.name}</b>
              <br />
              <small>
                {n === 0
                  ? tr('파일을 열 수 없어요. 형식이나 암호 보호 여부를 확인하세요.')
                  : n && first
                    ? tr('{0}쪽', n === 1 ? first : first + '–' + (start - 1))
                    : '…'}
              </small>
            </div>
            <Icon
              label={tr('앞으로 이동')}
              icon={ArrowUp}
              disabled={busy || !i}
              onClick={() => move(i, -1)}
            />
            <Icon
              label={tr('뒤로 이동')}
              icon={ArrowDown}
              disabled={busy || i === order.length - 1}
              onClick={() => move(i, 1)}
            />
            <Icon
              label={tr('삭제')}
              icon={Trash2}
              disabled={busy || order.length === 1}
              onClick={() => set(order.filter((file) => file !== f))}
            />
          </div>
        )
      })}
      <footer>
        <button className="soft" disabled={busy} onClick={close}>
          {tr('취소')}
        </button>
        <button
          className="primary"
          disabled={busy || !order.every((f) => counts.get(f))}
          onClick={() => save(order)}
        >
          {tr('다음')}
        </button>
      </footer>
    </Modal>
  )
}
