import { Maximize, Minimize } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { tr } from './i18n'
import './readerScreen.css'

type View = 'normal' | 'window' | 'browser'

function canSuggestF11() {
  return (
    /Windows NT|X11|Linux/i.test(navigator.userAgent) &&
    !/Android|Mobile|Tablet|CrOS/i.test(navigator.userAgent) &&
    window.matchMedia('(display-mode: browser) and (hover: hover) and (pointer: fine)').matches
  )
}

export function useReaderScreen(editing: boolean) {
  const [view, setView] = useState<View>('normal')
  const [showHint, setShowHint] = useState(false)
  const full = !editing && view !== 'normal'
  const leave = useCallback(() => {
    setShowHint(false)
    setView('normal')
  }, [])
  function toggle() {
    if (full) return leave()
    setView('window')
    setShowHint(canSuggestF11())
  }
  useEffect(() => {
    if (!showHint) return
    const timer = window.setTimeout(() => setShowHint(false), 3000)
    return () => window.clearTimeout(timer)
  }, [showHint])

  // F11 belongs to the browser. Only undo a layout change we made automatically.
  useEffect(() => {
    const display = window.matchMedia('(display-mode: fullscreen)')
    function sync() {
      if (display.matches) setShowHint(false)
      setView((current) => (current === 'window' ? current : display.matches ? 'browser' : 'normal'))
    }
    sync()
    display.addEventListener('change', sync)
    return () => display.removeEventListener('change', sync)
  }, [])
  useEffect(() => {
    if (!full) return
    function escape(e: KeyboardEvent) {
      if (
        e.key !== 'Escape' ||
        e.defaultPrevented ||
        e.isComposing ||
        document.querySelector('dialog[open]')
      )
        return
      if ((e.target as HTMLElement)?.closest('input,textarea,select,[contenteditable=true]')) return
      leave()
    }
    window.addEventListener('keydown', escape)
    return () => window.removeEventListener('keydown', escape)
  }, [full, leave])
  return { full, toggle, leave, showHint: full && showHint }
}

export function ScreenHint() {
  const [before, after] = tr('F11을 누르면 더 넓게 볼 수 있어요!').split('F11')
  return (
    <div className="toast screenHint" role="status">
      {before}
      <kbd>F11</kbd>
      {after}
    </div>
  )
}

export type ReaderScreen = ReturnType<typeof useReaderScreen>
export function ScreenButton({ screen }: { screen: ReaderScreen }) {
  const label = tr(screen.full ? '전체화면 종료' : '전체화면')
  const Symbol = screen.full ? Minimize : Maximize
  return (
    <button
      type="button"
      className="screenToggle"
      aria-label={label}
      title={label}
      aria-pressed={screen.full}
      onClick={screen.toggle}
    >
      <Symbol size={18} />
      <span>{label}</span>
    </button>
  )
}
