import { useRef, useState } from 'react'
import { Cloud, Download, Upload } from 'lucide-react'
import { tr } from './i18n'
import { backupKit, restoreKit } from './kitBackup'
import type { FolderSync } from './useDriveSync'

export function KitTransfer({ drive, sync }: { drive: () => void; sync?: FolderSync }) {
  const input = useRef<HTMLInputElement>(null)
  const [busy, wait] = useState(false)
  const [message, report] = useState('')
  const [error, fail] = useState('')
  async function run(file?: File) {
    if (busy) return
    wait(true)
    fail('')
    report('')
    try {
      if (file) {
        const n = await restoreKit(file)
        report(n ? tr('도구함에 {0}개를 추가했어요.', n) : tr('새로 추가할 항목이 없어요.'))
      } else await backupKit()
    } catch (e) {
      fail(
        e instanceof RangeError
          ? tr('도구함 백업은 300MB까지 지원해요.')
          : file
            ? tr('복원하지 못했어요. 도구함 백업 파일과 저장 공간을 확인해 주세요.')
            : tr('도구함 백업을 만들지 못했어요.'),
      )
    } finally {
      wait(false)
    }
  }
  return (
    <div className="transferHero kitTransfer">
      <b>{tr('도구함 백업')}</b>
      <p>{tr('실과 바늘, 실 사진, 구매 정보를 .kit.zip으로 저장해요. 도안은 따로 백업해 주세요.')}</p>
      <div>
        <button className="soft" disabled={busy} onClick={() => void run()}>
          <Download size={16} />
          {tr('도구함 저장')}
        </button>
        <button className="soft" disabled={busy} onClick={() => input.current?.click()}>
          <Upload size={16} />
          {tr('도구함 불러오기')}
        </button>
        <input
          ref={input}
          type="file"
          accept=".zip,application/zip"
          hidden
          onChange={(e) => {
            const file = e.target.files?.[0]
            e.target.value = ''
            if (file) void run(file)
          }}
        />
      </div>
      <small>{tr('기존 항목은 유지하고 달라진 내용은 사본으로 추가해요.')}</small>
      {busy && <small role="status">{tr('처리 중…')}</small>}
      {error && (
        <small role="alert" className="danger">
          {error}
        </small>
      )}
      {message && <small role="status">{message}</small>}
      <button className="link" disabled={busy} onClick={drive}>
        <Cloud size={16} />
        {tr('도구함 동기화')}
        {sync?.kit ? ' · ' + (sync.error || sync.status || 'Drive') : ''}
      </button>
    </div>
  )
}
