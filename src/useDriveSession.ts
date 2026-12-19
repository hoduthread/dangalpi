import { useCallback, useEffect, useState, useRef } from 'react'
import { connect, disconnected, Drive, driveEnabled, prepareGoogle } from './drive'
import { authOrigin, clearSession, hasSession, rememberResume, wantsResume } from './driveSession'
import { tr } from './i18n'
import { countFeature } from './visits'
import { lastFolder } from './storage'
import { usedSync, type Connection } from './useDriveSync'

export function useDriveSession(notice: (s: string) => void) {
  const [connection, setConnection] = useState<Connection>()
  const [remember, setRemember] = useState(() => driveEnabled && wantsResume())
  const [restore, setRestore] = useState(() => remember && (!!authOrigin || hasSession()))
  const [expired, setExpired] = useState(() => driveEnabled && usedSync(lastFolder()))
  const [online, setOnline] = useState(navigator.onLine)
  const [ready, setReady] = useState(false)
  const [connecting, setConnecting] = useState(false)
  const attempt = useRef(0)
  const reconnect = !connection && !restore && (expired || remember)
  const storageError = useCallback(() => notice(tr('이 기기에서 선택을 기억할 수 없어요.')), [notice])

  function keep(on: boolean) {
    if (!rememberResume(on)) {
      storageError()
      if (on) return
    }
    setRemember(on)
    if (!on) setRestore(false)
  }
  function change(next?: Connection) {
    attempt.current++
    setConnecting(false)
    setRestore(false)
    setExpired(false)
    if (!next) {
      lastFolder(null)
      keep(false)
    }
    setConnection(next)
  }
  const expire = useCallback(() => {
    clearSession()
    setConnection(undefined)
    setRestore(false)
    setExpired(true)
    notice(tr('Drive 연결이 만료됐어요. 기기에 계속 저장해요. 다시 연결하면 동기화돼요.'))
  }, [notice])
  useEffect(() => {
    const update = () => setOnline(navigator.onLine)
    window.addEventListener('online', update)
    window.addEventListener('offline', update)
    return () => {
      window.removeEventListener('online', update)
      window.removeEventListener('offline', update)
    }
  }, [])
  useEffect(() => {
    if (!restore || !online) return
    let cancelled = false
    const current = attempt.current
    Drive.restore()
      .then((next) => {
        if (cancelled || current !== attempt.current) return
        if (next) change(next)
        else expire()
      })
      .catch((e) => {
        if (cancelled || current !== attempt.current || !navigator.onLine) return
        if (e instanceof Error && e.message === disconnected) expire()
        else {
          setRestore(false)
          notice(tr('연결과 파일을 확인한 뒤 다시 시도하세요.'))
        }
      })
    return () => {
      cancelled = true
    }
  }, [restore, online, expire, notice])
  useEffect(() => {
    if (!connection) return
    const { drive, folder } = connection
    if (remember && !authOrigin) void drive.remember(folder).catch(storageError)
    if (drive.session) {
      let active = true
      let timer: number
      const check = async () => {
        clearTimeout(timer)
        if (!active || !navigator.onLine || document.hidden) return
        if (Date.now() >= drive.expires - 30000) {
          try {
            await drive.renew()
          } catch (e) {
            if (!active) return
            if (e instanceof Error && e.message === disconnected) expire()
            else timer = window.setTimeout(check, 15000)
            return
          }
        }
        if (active) timer = window.setTimeout(check, Math.max(10000, drive.expires - Date.now() - 30000))
      }
      void check()
      document.addEventListener('visibilitychange', check)
      window.addEventListener('online', check)
      return () => {
        active = false
        clearTimeout(timer)
        document.removeEventListener('visibilitychange', check)
        window.removeEventListener('online', check)
      }
    }
    const check = () => {
      if (Date.now() >= drive.expires) expire()
    }
    const timer = window.setTimeout(expire, Math.max(0, drive.expires - Date.now()))
    document.addEventListener('visibilitychange', check)
    return () => {
      window.clearTimeout(timer)
      document.removeEventListener('visibilitychange', check)
    }
  }, [connection, remember, expire, storageError])

  useEffect(() => {
    if (!reconnect || !online || !remember) return
    let active = true
    prepareGoogle()
      .then(() => {
        if (active) setReady(true)
      })
      .catch(() => {})
    return () => {
      active = false
    }
  }, [reconnect, online, remember])

  async function resume(showPanel: () => void) {
    if (!ready || !online || !remember) {
      showPanel()
      return
    }
    const current = ++attempt.current
    setConnecting(true)
    try {
      const drive = await connect(true, remember)
      const folder = await drive.resumeFolder(lastFolder())
      if (current !== attempt.current) return
      change({ drive, folder })
      countFeature('drive')
      if (!folder) showPanel()
    } catch (e) {
      if (current !== attempt.current) return
      setConnecting(false)
      notice(
        e instanceof Error && !(e instanceof TypeError)
          ? tr(e.message)
          : tr('연결과 파일을 확인한 뒤 다시 시도하세요.'),
      )
    }
  }
  return {
    connection,
    expire,
    change,
    remember,
    keep,
    online,
    reconnect,
    resume,
    restoring: restore,
    connecting,
  }
}
export type DriveSession = ReturnType<typeof useDriveSession>
