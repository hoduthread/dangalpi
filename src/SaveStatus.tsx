import {
  CheckCircle2,
  CloudCheck,
  Cloud,
  CloudOff,
  CloudUpload,
  CloudAlert,
  RefreshCw,
  HardDrive,
  TriangleAlert,
} from 'lucide-react'
import { tr } from './i18n'
import type { DriveSession } from './useDriveSession'
import type { FolderSync } from './useDriveSync'

type Props = {
  session: DriveSession
  sync?: FolderSync
  id: string
  saving: boolean
  error: string
  settings: (section: 'drive' | 'backup') => void
  library: () => void
}

function status({ session, sync, id, saving, error }: Props) {
  const active = !!sync?.enabled(id)
  if (error) return { label: error, icon: TriangleAlert, tone: 'alert', short: tr('저장 실패') }
  if (session.connecting)
    return { label: tr('Google 연결 중…'), icon: RefreshCw, tone: 'waiting', short: tr('연결 중') }
  if (session.reconnect)
    return { label: tr('Drive 재연결'), icon: CloudAlert, tone: 'alert', short: tr('재연결') }
  if (!session.online && (active || sync?.kit || session.restoring))
    return {
      label: tr('Drive 대기 중') + ' · ' + tr('오프라인'),
      icon: CloudOff,
      tone: 'waiting',
      short: tr('오프라인'),
    }
  if (session.restoring)
    return { label: tr('Drive 복원 중'), icon: RefreshCw, tone: 'waiting', short: tr('연결 중') }
  if (sync?.conflicts.has(id))
    return { label: tr('두 기록 비교'), icon: CloudAlert, tone: 'alert', short: tr('비교') }
  if (sync?.incoming.has(id))
    return { label: tr('새 기록 확인'), icon: Cloud, tone: 'waiting', short: tr('확인') }
  if (sync?.error || (session.connection && !session.connection.folder))
    return { label: tr('Drive 확인'), icon: CloudAlert, tone: 'alert', short: tr('확인') }
  if (saving)
    return {
      label: tr('저장 중'),
      icon: active ? CloudUpload : HardDrive,
      tone: 'waiting',
      short: tr('저장 중'),
    }
  if (active && sync) {
    if (sync.pending)
      return {
        label: tr(sync.uploading ? 'Drive 저장 중' : 'Drive 대기 중'),
        icon: CloudUpload,
        tone: 'waiting',
        short: tr(sync.uploading ? '저장 중' : '대기 중'),
      }
    return { label: tr('Drive 저장됨'), icon: CloudCheck, tone: 'saved', short: tr('저장됨') }
  }
  return {
    label: tr('기기에 저장됨'),
    icon: session.connection ? HardDrive : CheckCircle2,
    tone: 'local',
    short: tr('기기'),
  }
}

export function SaveStatus(props: Props) {
  const { session, error, settings, sync } = props
  const { label, icon: Icon, tone, short } = status(props)
  const drive =
    !error && !!(session.connection || session.restoring || session.reconnect || session.connecting)
  const panel = () => settings(drive ? 'drive' : 'backup')
  return (
    <button
      className="saveStatus"
      data-tone={tone}
      data-short={short}
      data-drive={drive || undefined}
      aria-label={label}
      title={
        sync?.error ||
        (drive && tone === 'local'
          ? tr('이 도안 자동 저장 꺼짐')
          : tone === 'saved' && sync?.synced(props.id)
            ? label + ' · ' + new Date(sync.synced(props.id)!).toLocaleString()
            : label)
      }
      disabled={session.connecting}
      onClick={() => {
        if (!error && (sync?.conflicts.has(props.id) || sync?.incoming.has(props.id))) props.library()
        else if (!error && session.reconnect) void session.resume(panel)
        else panel()
      }}
    >
      <Icon size={18} />
      <span aria-live="polite">{label}</span>
    </button>
  )
}
