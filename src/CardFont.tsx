import { useEffect, useRef, useState } from 'react'
import {
  defaultFont,
  fontLanguages,
  groups,
  fontSizeText,
  extraFonts,
  extraFont,
  fontLabel,
  fontLocale,
  getFont,
  type AppFont,
  type ExtraFont,
} from './fonts'
import { downloadFont, savedFonts } from './fontDownloads'
import { tr } from './i18n'

export function useSavedFonts() {
  const [saved, set] = useState(new Set<ExtraFont['id']>())
  useEffect(() => {
    let active = true
    const refresh = () =>
      void savedFonts().then((ids) => {
        if (active) set(ids)
      })
    refresh()
    window.addEventListener('focus', refresh)
    return () => {
      active = false
      window.removeEventListener('focus', refresh)
    }
  }, [])
  return { saved, refresh: async () => set(await savedFonts()) }
}

// Keep the previous artwork until the new face has decoded. A late download
// must never overwrite a newer choice or leave an old export button enabled.
export function useCardFont<T extends '' | 'pretendard'>(initial: T) {
  const [value, set] = useState<AppFont | T>(initial)
  const [pending, wait] = useState<ExtraFont>()
  const [message, report] = useState('')
  const { saved, refresh } = useSavedFonts()
  const serial = useRef(0)
  async function choose(id: string) {
    const n = ++serial.current
    const f = extraFont(id)
    wait(f)
    report('')
    if (!f) {
      set(id ? getFont(id).id : initial)
      return
    }
    try {
      const stored = await downloadFont(f)
      if (n === serial.current) {
        set(f.id)
        if (!stored) report(tr('저장 공간을 사용할 수 없어 이번에만 적용돼요.'))
        void refresh()
      }
    } catch {
      if (n === serial.current) report(tr('글꼴을 받지 못했어요. 연결을 확인하고 다시 선택하세요.'))
    } finally {
      if (n === serial.current) wait(undefined)
    }
  }
  return { value, pending, message, saved, choose }
}

export function CardFontSelect({
  card,
  id,
  designDefault = false,
}: {
  card: ReturnType<typeof useCardFont>
  id: string
  designDefault?: boolean
}) {
  const { value, pending, message, saved, choose } = card
  const first = fontLocale()
  const locales = Object.keys(fontLanguages) as ExtraFont['locale'][]
  return (
    <>
      <select id={id} value={pending?.id ?? value} onChange={(e) => void choose(e.target.value)}>
        {designDefault && <option value="">{tr('디자인 기본값')}</option>}
        <option value={defaultFont.id}>{fontLabel(defaultFont)}</option>
        {[first, ...locales.filter((l) => l !== first)].map((locale) =>
          groups.map((group) => (
            <optgroup key={locale + group} label={fontLanguages[locale] + ' · ' + tr(group)}>
              {extraFonts
                .filter((f) => f.locale === locale && f.group === group)
                .map((f) => (
                  <option key={f.id} value={f.id}>
                    {fontLabel(f)}
                    {saved.has(f.id) ? ' ✓' : ' ↓ ' + fontSizeText(f.bytes)}
                  </option>
                ))}
            </optgroup>
          )),
        )}
      </select>
      <small className="fontStatus" role="status">
        {pending ? tr('글꼴 받는 중…') : message || tr('↓ 표시된 글꼴은 선택하면 이 기기에 저장돼요.')}
      </small>
    </>
  )
}
