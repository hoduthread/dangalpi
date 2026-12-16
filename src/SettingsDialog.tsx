import { tr } from './i18n.ts'
import { Cloud, Download, HardDrive, Monitor, Upload } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { DrivePanel, type DriveProps } from './DrivePanel'
import { rowProgress } from './model'
import { Modal, type SettingsSection } from './ui'
import { BackupHistory } from './WorkHints'
import { KitTransfer } from './KitTransfer'

const sections = [
  ['screen', '화면 설정', Monitor],
  ['backup', '백업 및 복원', HardDrive],
  ['drive', '자동 동기화', Cloud],
] as const

type Props = DriveProps & {
  initial?: SettingsSection
  close: () => void
  download: () => void
  restore: () => void
  children: ReactNode
}

export function SettingsDialog({
  initial = 'screen',
  close,
  download,
  restore,
  children,
  ...drive
}: Props) {
  const [section, select] = useState(initial)
  const [waiting, setWaiting] = useState('')
  const { book, connection, sync } = drive
  // Keep an active Drive transfer open, but allow leaving a pending sign-in.
  const transferring = !!waiting && !!connection
  return (
    <Modal
      title={tr('설정 및 백업')}
      close={() => {
        if (!transferring) close()
      }}
    >
      <div className="settingsNav" role="group" aria-label={tr('설정 항목')}>
        {sections.map(([id, label, Icon]) => (
          <button
            key={id}
            aria-pressed={section === id}
            disabled={transferring && section !== id}
            onClick={() => {
              if (section === id) return
              setWaiting('')
              select(id)
            }}
          >
            <Icon size={18} />
            {tr(label)}
            {id === 'drive' && sync?.error && <i className="syncWarning" title={sync.error} />}
          </button>
        ))}
      </div>
      <div className="settingsBody" key={section}>
        {section === 'screen' && children}
        {section === 'backup' && (
          <div className="transfer">
            <div className="transferHero">
              <b>
                {book.title} · {rowProgress(book).done}
                {tr('단 완료')}
              </b>
              <p>
                {tr(
                  '도안 원본과 진행 기록, 작업 로그, 메모, 필기를 .knit.zip 파일로 저장해요. 로그인은 필요 없어요.',
                )}
              </p>
              <button className="primary" onClick={download}>
                <Download /> {tr('현재 도안 백업')}
              </button>
              <BackupHistory key={book.id} id={book.id} synced={sync?.synced(book.id)} />
            </div>
            <button className="soft" onClick={restore}>
              <Upload /> {tr('백업 불러오기')}
            </button>
            <p>
              {tr(
                '기존 도안을 유지하고 사본을 추가해요. Windows 앱의 projects.json은 원본 PDF나 사진도 필요해요.',
              )}
            </p>
            <KitTransfer drive={() => select('drive')} sync={sync} />
          </div>
        )}
        {section === 'drive' && <DrivePanel {...drive} waiting={waiting} setWaiting={setWaiting} />}
      </div>
    </Modal>
  )
}
