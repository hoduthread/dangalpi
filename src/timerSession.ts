import type { Book } from './model'
import { pauseTimer } from './workTime.ts'

// The book owns the session and all completed spans. This tiny device-only
// checkpoint bounds a running span if the browser discards the page.
export function timerSession(namespace: string) {
  const key = (id: string) => namespace + ':timer:' + id
  const reloadKey = namespace + ':timer-reload'
  let active: { id: string; since: number } | undefined

  function watch(id: string, since: number | undefined) {
    if (since === undefined) return
    const current = { id, since }
    active = current
    let departedAt: number | undefined
    function mark() {
      // A late visibilitychange must not overwrite the pagehide checkpoint
      // after its matching reload handoff has already been saved.
      if (departedAt !== undefined) return departedAt
      const at = Date.now()
      try {
        localStorage.setItem(key(id), JSON.stringify({ since, at }))
      } catch {
        // Fall back to the last saved book timestamp.
      }
      return at
    }
    function leaving() {
      // pagehide also fires on reload. Only this tab can claim that handoff.
      const at = mark()
      departedAt = at
      try {
        sessionStorage.setItem(reloadKey, JSON.stringify({ id, since, at }))
      } catch {
        /* A reload without session storage will simply pause. */
      }
    }
    function returning() {
      departedAt = undefined
      mark()
    }
    mark()
    const interval = window.setInterval(mark, 10000)
    // Hidden can mean YouTube, another tab or a locked phone. It is not a stop.
    document.addEventListener('visibilitychange', mark)
    window.addEventListener('pagehide', leaving)
    window.addEventListener('pageshow', returning)
    return () => {
      if (active === current) active = undefined
      window.clearInterval(interval)
      document.removeEventListener('visibilitychange', mark)
      window.removeEventListener('pagehide', leaving)
      window.removeEventListener('pageshow', returning)
    }
  }

  function read(book: Book, opening = false) {
    const since = book.workTime?.since
    if (since === undefined || (active?.id === book.id && active.since === since)) return book
    const now = Date.now()
    let until = Math.max(since, book.updated)
    try {
      const last = JSON.parse(localStorage.getItem(key(book.id)) || 'null')
      if (last?.since === since && Number.isSafeInteger(last.at)) until = Math.max(until, last.at)
      if (opening) {
        const handoff = JSON.parse(sessionStorage.getItem(reloadKey) || 'null')
        sessionStorage.removeItem(reloadKey)
        const nav = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined
        const { navigation } = window as Window & {
          navigation?: { activation: NavigationActivation | null }
        }
        const type = navigation?.activation?.navigationType ?? nav?.type
        if (
          type === 'reload' &&
          handoff?.id === book.id &&
          handoff.since === since &&
          handoff.at === last?.at &&
          now >= handoff.at &&
          now - handoff.at < 30000
        )
          return book
      }
    } catch {
      /* Storage may be unavailable. Never assume the whole gap was worked. */
    }
    pauseTimer(book, Math.min(now, until))
    return book
  }
  function forget(id: string) {
    try {
      localStorage.removeItem(key(id))
    } catch {
      /* Device storage may be disabled. */
    }
  }
  return { watch, read, forget }
}
