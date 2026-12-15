import { tr } from './i18n.ts'
import { Lightbulb, LightbulbOff, LockKeyhole, LockKeyholeOpen } from 'lucide-react'
import { useEffect, useState } from 'react'

type Props = {
  locked: boolean
  editing: boolean
  toggleLock: () => void
  notice: (message: string) => void
}

export function ScreenTools({ locked, editing, toggleLock, notice }: Props) {
  const [wanted, setWanted] = useState(false)
  const [lit, setLit] = useState(false)
  const supported = !!navigator.wakeLock?.request

  useEffect(() => {
    if (!wanted) return
    let lock: WakeLockSentinel | undefined
    let requestId = 0
    let pending = false
    function release() {
      ++requestId
      pending = false
      const old = lock
      lock = undefined
      if (old && !old.released) void old.release().catch(() => {})
    }
    function interrupted() {
      setLit(false)
      if (!document.hidden) {
        setWanted(false)
        notice(tr('기기에서 화면 켜짐 유지를 해제했어요. 전구를 눌러 다시 켜세요.'))
      }
    }
    async function acquire() {
      if (document.hidden || pending || lock) return
      pending = true
      const id = ++requestId
      try {
        const next = await navigator.wakeLock.request('screen')
        // A pending request can resolve after the user switches tabs or turns it off.
        if (id !== requestId || document.hidden) {
          await next.release()
          return
        }
        if (next.released) {
          interrupted()
          return
        }
        lock = next
        next.addEventListener(
          'release',
          () => {
            if (lock !== next) return
            lock = undefined
            interrupted()
          },
          { once: true },
        )
        setLit(true)
        notice(tr('화면 켜짐 유지를 켰어요.'))
      } catch {
        if (id === requestId && !document.hidden) {
          setWanted(false)
          setLit(false)
          notice(tr('화면을 계속 켜둘 수 없어요. 절전 모드와 브라우저 설정을 확인하세요.'))
        }
      } finally {
        if (id === requestId) pending = false
      }
    }
    function suspend() {
      release()
      setLit(false)
    }
    function visibility() {
      if (document.hidden) suspend()
      else void acquire()
    }
    document.addEventListener('visibilitychange', visibility)
    window.addEventListener('pagehide', suspend)
    window.addEventListener('pageshow', visibility)
    void acquire()
    return () => {
      document.removeEventListener('visibilitychange', visibility)
      window.removeEventListener('pagehide', suspend)
      window.removeEventListener('pageshow', visibility)
      release()
    }
  }, [wanted, notice])

  const Bulb = supported ? Lightbulb : LightbulbOff
  const Lock = locked ? LockKeyhole : LockKeyholeOpen
  return (
    <div className="screenTools" role="group" aria-label={tr('화면 켜짐과 도안 잠금')}>
      <button
        className="lightSwitch"
        aria-label={tr('화면 켜짐 유지')}
        title={
          !supported ? tr('화면 켜짐 유지 미지원') : lit ? tr('화면 켜짐 유지 끄기') : tr('화면 켜짐 유지')
        }
        aria-pressed={lit}
        aria-busy={wanted && !lit}
        onClick={() => {
          if (!supported) {
            notice(
              tr('이 브라우저는 화면 켜짐 유지를 지원하지 않아요. 기기의 자동 잠금 시간을 조절해 주세요.'),
            )
            return
          }
          if (wanted) {
            setLit(false)
            notice(tr('화면 켜짐 유지를 껐어요.'))
          }
          setWanted(!wanted)
        }}
      >
        <Bulb />
      </button>
      <button
        className="patternLock"
        disabled={editing}
        title={locked ? tr('도안 잠금 해제') : tr('도안 잠금')}
        aria-label={locked ? tr('도안 잠금 해제') : tr('도안 잠금')}
        aria-pressed={locked}
        onClick={toggleLock}
      >
        <Lock />
        {locked && <span>{tr('잠금 해제')}</span>}
      </button>
    </div>
  )
}
