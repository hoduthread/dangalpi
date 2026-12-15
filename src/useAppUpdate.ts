import { useEffect, useRef, useState } from 'react'
import { tr } from './i18n'

// Only the tab that explicitly asked to update should reload. A late
// controllerchange after a timeout must not interrupt a new edit.
function activate(worker: ServiceWorker) {
  const sw = navigator.serviceWorker
  return new Promise<void>((resolve, reject) => {
    const timeout = window.setTimeout(() => finish(false), 15000)
    const changed = () => {
      if (sw.controller === worker) finish(true)
    }
    function finish(ok: boolean) {
      clearTimeout(timeout)
      sw.removeEventListener('controllerchange', changed)
      if (ok) resolve()
      else reject()
    }
    sw.addEventListener('controllerchange', changed)
    try {
      worker.postMessage('APPLY_UPDATE')
    } catch {
      finish(false)
    }
  })
}

export function useAppUpdate() {
  const [registration, setRegistration] = useState<ServiceWorkerRegistration>()
  const [ready, setReady] = useState<ServiceWorker>()
  const [later, setLater] = useState<ServiceWorker>()
  const [applying, setApplying] = useState(false)
  const [failed, setFailed] = useState(false)
  const [checking, setChecking] = useState(false)
  const lastCheck = useRef(Date.now())

  useEffect(() => {
    if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return
    navigator.serviceWorker
      .register('./sw.js', { updateViaCache: 'none' })
      .then(setRegistration)
      .catch(() => console.warn(tr('오프라인 저장을 시작하지 못했습니다.')))
  }, [])

  useEffect(() => {
    if (!registration) return
    const sw = navigator.serviceWorker
    let current = sw.controller
    let installing: ServiceWorker | null = null
    function changed() {
      if (current && sw.controller && sw.controller !== current) setReady(sw.controller)
      current = sw.controller
    }
    const inspect = () => {
      if (registration.waiting && sw.controller) setReady(registration.waiting)
    }
    const watch = () => {
      installing?.removeEventListener('statechange', inspect)
      installing = registration.installing
      installing?.addEventListener('statechange', inspect)
      inspect()
    }
    const check = () => {
      if (document.hidden || !navigator.onLine || Date.now() - lastCheck.current < 5 * 60000) return
      lastCheck.current = Date.now()
      void registration.update().catch(() => {})
    }
    watch()
    registration.addEventListener('updatefound', watch)
    sw.addEventListener('controllerchange', changed)
    document.addEventListener('visibilitychange', check)
    window.addEventListener('online', check)
    const timer = window.setInterval(check, 60 * 60000)
    return () => {
      clearInterval(timer)
      window.removeEventListener('online', check)
      document.removeEventListener('visibilitychange', check)
      sw.removeEventListener('controllerchange', changed)
      registration.removeEventListener('updatefound', watch)
      installing?.removeEventListener('statechange', inspect)
    }
  }, [registration])

  async function checkNow(notice: (message: string) => void) {
    if (!registration || checking) return
    setChecking(true)
    lastCheck.current = Date.now()
    try {
      await registration.update()
      const worker = registration.installing
      if (worker) {
        notice(tr('새 버전을 내려받고 있어요.'))
        worker.addEventListener(
          'statechange',
          () => {
            if (worker.state === 'redundant' && !registration.waiting)
              notice(tr('업데이트하지 못했어요. 다시 시도해 주세요.'))
          },
          { once: true },
        )
      } else if (!registration.waiting) {
        notice(tr('최신 버전이에요.'))
      }
    } catch {
      notice(tr('업데이트를 확인하지 못했어요. 연결을 확인해 주세요.'))
    } finally {
      setChecking(false)
    }
  }
  async function apply() {
    if (!ready || applying) return
    setApplying(true)
    setFailed(false)
    try {
      if (registration?.waiting) await activate(registration.waiting)
      else if (navigator.serviceWorker.controller !== ready) throw Error()
      window.location.reload()
    } catch {
      setApplying(false)
      setFailed(true)
    }
  }
  function defer() {
    setLater(ready)
    setFailed(false)
  }
  return {
    enabled: !!registration,
    available: !!ready,
    announce: !!ready && later !== ready,
    defer,
    applying,
    failed,
    apply,
    checking,
    checkNow,
  }
}
