import { useRef, useState } from 'react'
import { Copy } from 'lucide-react'
import { tr } from './i18n.ts'
import { Modal } from './ui'

export function LogCopy({
  title,
  text,
  close,
  back,
}: {
  title: string
  text: string
  close: () => void
  back: string
}) {
  const [feedback, say] = useState('')
  const preview = useRef<HTMLTextAreaElement>(null)
  async function copy() {
    const field = preview.current!
    field.focus()
    field.select()
    try {
      await navigator.clipboard.writeText(field.value)
      say(tr('복사했어요. 원하는 곳에 붙여넣으세요.'))
    } catch {
      say(tr('선택된 글을 직접 복사하세요.'))
    }
  }
  return (
    <Modal title={title} close={close} wide>
      <label>
        {tr('복사할 내용')}
        <textarea ref={preview} rows={10} defaultValue={text} />
      </label>
      <small role="status">
        {feedback || tr('필요한 부분만 편집해서 복사하세요. 원래 기록은 바뀌지 않아요.')}
      </small>
      <footer>
        <button onClick={close}>{back}</button>
        <button className="primary" onClick={copy}>
          <Copy />
          {tr('복사하기')}
        </button>
      </footer>
    </Modal>
  )
}
