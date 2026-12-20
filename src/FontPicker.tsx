import { tr } from './i18n.ts'
import { Check, Download, Trash2, HardDrive, Languages } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import {
  fontLabel,
  fontStyle,
  defaultFont,
  groups,
  getFont,
  extraFont,
  extraFonts,
  fontLanguages,
  fontLocale,
  fontSizeText,
  type ExtraFont,
  type AppFont,
} from './fonts'
import {
  downloadFont,
  saveFont,
  removeFont,
  fontSample,
  previewSavedFont,
  hasLoadedFont,
} from './fontDownloads'
import { useSavedFonts } from './CardFont'
import { Modal } from './ui'

function Sample({ font, preview, saved }: { font: ExtraFont; preview: string; saved: boolean }) {
  const [ready, set] = useState(hasLoadedFont(font))
  const custom = !!preview.trim()
  useEffect(() => {
    if (!custom || !saved || ready) return
    let active = true
    void previewSavedFont(font)
      .then((ok) => {
        if (active) set(ok)
      })
      .catch(() => {
        /* Use the static sample. */
      })
    return () => {
      active = false
    }
  }, [font, custom, saved, ready])
  return custom && hasLoadedFont(font) ? (
    <span style={fontStyle(font.id)}>{preview.trim()}</span>
  ) : (
    <img alt={font.locale === 'ko' ? '단갈피와 함께 12단' : ''} src={fontSample(font)} />
  )
}

export function FontPicker({
  current,
  choose,
  close,
}: {
  current: AppFont
  choose: (id: AppFont) => void
  close: () => void
}) {
  const [locale, change] = useState(extraFont(current)?.locale ?? fontLocale())
  const [group, setGroup] = useState(getFont(current).group)
  const [preview, setPreview] = useState('')
  const { saved, refresh } = useSavedFonts()
  const [pending, wait] = useState<ExtraFont>()
  const [message, report] = useState('')
  const [progress, track] = useState('')
  const stop = useRef(false)
  const alive = useRef(true)
  useEffect(() => {
    alive.current = true
    return () => {
      alive.current = false
      stop.current = true
    }
  }, [])
  const remaining = extraFonts.filter((f) => !saved.has(f.id))
  const local = remaining.filter((f) => f.locale === locale)
  const size = (list: readonly ExtraFont[]) => fontSizeText(list.reduce((total, f) => total + f.bytes, 0))
  const busy = !!pending || !!progress
  async function downloadGroup(list: readonly ExtraFont[]) {
    report('')
    stop.current = false
    let failed = false
    for (const [index, f] of list.entries()) {
      if (stop.current) break
      track(index + 1 + ' / ' + list.length)
      try {
        if (!(await saveFont(f))) {
          failed = true
          break
        }
      } catch {
        failed = true
        if (!navigator.onLine) break
      }
      if (alive.current) await refresh()
    }
    if (!alive.current) return
    track('')
    if (failed) report(tr('일부 글꼴을 저장하지 못했어요. 연결과 저장 공간을 확인한 뒤 다시 시도하세요.'))
  }
  async function manage(f: ExtraFont, action: 'apply' | 'save' | 'remove') {
    report('')
    wait(f)
    try {
      if (action === 'remove') await removeFont(f)
      else if (action === 'save') {
        if (!(await saveFont(f)))
          report(tr('일부 글꼴을 저장하지 못했어요. 연결과 저장 공간을 확인한 뒤 다시 시도하세요.'))
      } else {
        await downloadFont(f)
        if (alive.current) choose(f.id)
        return
      }
    } catch {
      report(
        tr(
          action === 'remove'
            ? '글꼴을 삭제하지 못했어요.'
            : '글꼴을 받지 못했어요. 연결을 확인하고 다시 선택하세요.',
        ),
      )
    } finally {
      if (alive.current) {
        await refresh()
        wait(undefined)
      }
    }
  }
  return (
    <Modal title={tr('화면 글꼴')} close={close} wide>
      <div className="fontPicker">
        <div className="fontToolbar">
          <label>
            <Languages size={16} />
            <select
              aria-label={tr('글꼴 언어')}
              value={locale}
              onChange={(e) => change(e.target.value as ExtraFont['locale'])}
            >
              {Object.entries(fontLanguages).map(([code, label]) => (
                <option key={code} value={code}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <button className="link" disabled={busy} onClick={() => choose(defaultFont.id)}>
            {current === defaultFont.id && <Check size={15} />}
            {tr('기본 글꼴로')}
          </button>
        </div>
        <input
          type="text"
          aria-label={tr('글꼴 미리보기 문구')}
          placeholder={tr('미리 볼 문구를 입력하세요')}
          maxLength={40}
          value={preview}
          onChange={(e) => setPreview(e.target.value)}
        />
        <div className="fontTabs" role="group" aria-label={tr('글꼴 종류')}>
          {groups.map((name) => (
            <button key={name} aria-pressed={name === group} onClick={() => setGroup(name)}>
              {tr(name)}
            </button>
          ))}
        </div>
        <div className="fontGrid" data-locale={locale}>
          {extraFonts
            .filter((f) => f.locale === locale && f.group === group)
            .map((f) => {
              const active = current === f.id
              const stored = saved.has(f.id)
              const label = fontLabel(f)
              return (
                <div className={'fontTile' + (active ? ' chosen' : '')} key={f.id}>
                  <button
                    className="faceChoice"
                    aria-label={label}
                    aria-pressed={active}
                    disabled={busy}
                    onClick={() => void manage(f, 'apply')}
                  >
                    <small>{label}</small>
                    <Sample key={String(stored)} font={f} preview={preview} saved={stored} />
                  </button>
                  <div className="fontFile">
                    {stored && (
                      <span>
                        {active ? <Check size={15} /> : <HardDrive size={14} />}
                        {fontSizeText(f.bytes)}
                      </span>
                    )}
                    {(!stored || !active) && (
                      <button
                        disabled={busy}
                        aria-label={tr(stored ? '기기에서 글꼴 삭제' : '글꼴 받기') + ' ' + label}
                        onClick={() => void manage(f, stored ? 'remove' : 'save')}
                      >
                        {pending === f ? (
                          '…'
                        ) : stored ? (
                          <Trash2 size={15} />
                        ) : (
                          <>
                            <Download size={14} />
                            {fontSizeText(f.bytes)}
                          </>
                        )}
                      </button>
                    )}
                  </div>
                </div>
              )
            })}
        </div>
        <small role="status" className="fontStatus">
          {pending
            ? tr('글꼴 받는 중…')
            : message ||
              tr(
                preview.trim()
                  ? '받은 글꼴에서 입력한 문구를 미리 볼 수 있어요.'
                  : '선택하면 글꼴을 받아 적용해요.',
              )}
        </small>
        <div className="fontStorage">
          <span>{tr('글꼴 {0}개 저장됨', saved.size)}</span>
          {progress ? (
            <button
              onClick={() => {
                stop.current = true
              }}
            >
              {progress} · {tr('받기 중지')}
            </button>
          ) : remaining.length ? (
            <div className="fontBundles">
              {local.length > 0 && local.length < remaining.length && (
                <button disabled={busy} onClick={() => void downloadGroup(local)}>
                  <Download size={15} />
                  <span>
                    {tr('{0} 받기', fontLanguages[locale])}
                    <small>{size(local)}</small>
                  </span>
                </button>
              )}
              <button disabled={busy} onClick={() => void downloadGroup(remaining)}>
                <Download size={15} />
                <span>
                  {tr('전체 받기')}
                  <small>{size(remaining)}</small>
                </span>
              </button>
            </div>
          ) : (
            <b>{tr('모두 받았어요')}</b>
          )}
        </div>
        <a href="./font-credits.txt" target="_blank" rel="noopener">
          {tr('글꼴 출처와 사용 조건')}
        </a>
      </div>
    </Modal>
  )
}
