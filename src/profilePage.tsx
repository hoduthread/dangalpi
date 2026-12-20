import { createRoot } from 'react-dom/client'
import { useEffect, useState, useMemo, useRef, type ReactNode } from 'react'
import {
  ArrowUpRight,
  Check,
  ChevronDown,
  Palette,
  Grid2X2,
  UserRound,
  Trash2,
  Eye,
  RotateCcw,
  ChevronRight,
  ImagePlus,
  Languages,
} from 'lucide-react'
import { tr, language, languages, setPageLanguage } from './i18n'
import { fonts, fontLabel, getFont, type AppFont } from './fonts'
import { ExportActions, type CardFile } from './CardExport'
import { renderProfile, designs, colors, type ProfileArt } from './profileArt'
import { traits, example, blank, crafts, craftLabel, details, type Intro } from './profileData'
import { SwatchEditor, useSwatch } from './SwatchEditor'
import { initialSwatch } from './profileSwatch'
import './style.css'
import './fonts.css'
import './profile.css'

const center = { x: 0.5, y: 0.5, zoom: 1 }

function Preview({ art, empty, busy }: { art: ProfileArt; empty: boolean; busy: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null)
  const [result, setResult] = useState<CardFile & { art: ProfileArt }>()
  const [error, fail] = useState('')
  useEffect(() => {
    let active = true,
      timer = 0,
      url = ''
    fail('')
    async function draw() {
      try {
        await Promise.all([
          document.fonts.load('730 56px Pretendard'),
          document.fonts.load('400 48px "' + getFont(art.font).family + '"'),
        ])
        if (!active) return
        const canvas = ref.current!
        renderProfile(canvas.getContext('2d')!, art)
        timer = window.setTimeout(() => {
          canvas.toBlob((blob) => {
            if (!active) return
            if (!blob) {
              fail(tr('카드를 만들 수 없어요. 다시 시도하세요.'))
              return
            }
            url = URL.createObjectURL(blob)
            setResult({ art, url, file: new File([blob], 'dangalpi-profile.png', { type: 'image/png' }) })
          }, 'image/png')
        }, 120)
      } catch {
        if (active) fail(tr('카드를 만들 수 없어요. 다시 시도하세요.'))
      }
    }
    void draw()
    return () => {
      active = false
      clearTimeout(timer)
      if (url) URL.revokeObjectURL(url)
    }
  }, [art])
  const ready = !busy && result?.art === art ? result : undefined
  const alt = [
    ...Object.values(art.intro).flatMap((v) => (Array.isArray(v) ? v.map(craftLabel) : [v])),
    ...art.tags.map((v) => tr(v)),
  ]
    .filter(Boolean)
    .join(' · ')
  return (
    <section className="pc-preview" id="card-preview">
      <div className="pc-status">
        <b>
          <Eye />
          {tr(empty ? '예시 미리보기' : '미리보기')}
        </b>
        <span>PNG　1080 × 1350</span>
      </div>
      <canvas
        width="1080"
        height="1350"
        role="img"
        ref={ref}
        aria-label={alt || tr(art.photo ? '작품 사진' : '편물')}
      />
      {error && <small role="alert">{error}</small>}
      <ExportActions ready={ready} key={ready?.url} />
    </section>
  )
}

function Choice({
  text,
  active,
  choose,
  disabled = false,
}: {
  text: string
  active: boolean
  choose: () => void
  disabled?: boolean
}) {
  return (
    <button aria-pressed={active} disabled={disabled} onClick={choose}>
      {active && <Check size={16} />}
      {text}
    </button>
  )
}
function Group({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <div role="group" aria-label={tr(label)}>
      <b>
        {tr(label)} {hint && <small>{tr(hint)}</small>}
      </b>
      {children}
    </div>
  )
}
function App() {
  const [lang, setLang] = useState(language)
  const [tab, select] = useState(0)
  const [intro, edit] = useState(blank)
  const [tags, setTags] = useState<string[]>([])
  const [design, style] = useState(0)
  const [color, palette] = useState(0)
  const [font, letter] = useState<AppFont>('pretendard')
  const [photo, setPhoto] = useState<ImageBitmap>()
  const [usingPhoto, togglePhoto] = useState(false)
  const swatch = useSwatch()
  const [crop, position] = useState(center)
  const [busy, wait] = useState(false)
  const [error, fail] = useState(false)
  const upload = useRef<HTMLInputElement>(null)
  const serial = useRef(0)
  const sample = useMemo(() => example(), [lang])
  const empty =
    !(photo && usingPhoto) &&
    swatch.present === initialSwatch &&
    !tags.length &&
    !Object.values(intro)
      .flat()
      .some((s) => s.trim())
  const art = useMemo(
    () => ({
      intro: empty ? sample : intro,
      tags: empty ? traits.slice(0, 2) : tags,
      design,
      color,
      font,
      photo: usingPhoto ? photo : undefined,
      swatch: swatch.present,
      crop,
    }),
    [intro, empty, sample, tags, design, color, font, photo, crop, usingPhoto, swatch.present],
  )
  useEffect(() => {
    document.title = tr('뜨개 프로필 만들기') + ' · ' + (lang === 'ko' ? '단갈피' : 'Dangalpi')
    document.documentElement.lang = lang
  }, [lang])
  useEffect(() => () => photo?.close(), [photo])
  useEffect(() => {
    function paste(e: ClipboardEvent) {
      const file = Array.from(e.clipboardData?.files ?? []).find((f) => f.type.startsWith('image/'))
      if (file) {
        e.preventDefault()
        select(0)
        void load(file)
      }
    }
    window.addEventListener('paste', paste)
    return () => {
      serial.current++
      window.removeEventListener('paste', paste)
    }
  }, [])
  async function load(file?: File) {
    const token = ++serial.current
    fail(false)
    if (!file) {
      wait(false)
      position(center)
      setPhoto(undefined)
      togglePhoto(false)
      return
    }
    wait(true)
    try {
      if (!/^image\/(png|jpeg|webp)$/.test(file.type)) throw Error()
      const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' })
      if (serial.current !== token) {
        bitmap.close()
        return
      }
      position(center)
      setPhoto(bitmap)
      togglePhoto(true)
    } catch {
      if (serial.current === token) fail(true)
    } finally {
      if (serial.current === token) wait(false)
    }
  }
  function reset() {
    if (!window.confirm(tr('입력한 내용과 사진, 배색 무늬를 모두 초기화할까요?'))) return
    swatch.reset()
    edit(blank())
    setTags([])
    void load()
  }
  function field(key: Exclude<keyof Intro, 'crafts'>, name: string, max = 22) {
    return (
      <label>
        {tr(name)}
        <input
          type="text"
          inputMode={key === 'year' ? 'numeric' : 'text'}
          maxLength={max}
          value={intro[key]}
          placeholder={key === 'extra' ? tr('올해 양말 8켤레 완성') : sample[key]}
          onChange={(e) =>
            edit({ ...intro, [key]: key === 'year' ? e.target.value.replace(/\D/g, '') : e.target.value })
          }
        />
      </label>
    )
  }
  const options = [
    <div className="pc-fields">
      <div className="pc-pair">
        {field('name', '닉네임', 16)}
        {field('handle', 'SNS 계정', 30)}
      </div>
      <div className="pc-pair pc-mode">
        {field('year', '뜨개 시작 연도', 4)}
        <Group label="뜨개 방식">
          <div className="pc-chips">
            {crafts.map((v) => (
              <Choice
                key={v}
                text={craftLabel(v)}
                active={intro.crafts.includes(v)}
                choose={() => edit({ ...intro, crafts: toggle(intro.crafts, v) })}
              />
            ))}
          </div>
        </Group>
      </div>
      <Group label="나를 표현하는 태그" hint="최대 3개">
        <div className="pc-chips pc-tags">
          {traits.map((v) => (
            <Choice
              key={v}
              text={tr(v)}
              active={tags.includes(v)}
              disabled={tags.length === 3 && !tags.includes(v)}
              choose={() => setTags(toggle(tags, v))}
            />
          ))}
        </div>
      </Group>
      {field('bio', '한마디', 44)}
      <details>
        <summary>
          {tr('더 적어볼까요?')}
          <small>
            {tr('좋아하는 실')} · {tr('요즘 뜨는 작품')}
          </small>
          <ChevronDown />
        </summary>
        <div className="pc-pair">
          {(Object.keys(details) as (keyof typeof details)[]).map((k) => (
            <div key={k}>{field(k, details[k])}</div>
          ))}
        </div>
      </details>
      <div className="pc-photo">
        <input
          type="file"
          hidden
          ref={upload}
          accept="image/png,image/jpeg,image/webp"
          onChange={(e) => {
            const f = e.target.files?.[0]
            if (f) void load(f)
            e.target.value = ''
          }}
        />
        <button disabled={busy} onClick={() => upload.current?.click()}>
          <i>
            <ImagePlus />
          </i>
          <span>
            {tr(photo ? '이미지 변경' : '사진 추가')}
            <small>
              {tr(
                photo
                  ? '사진은 이 화면에서만 사용해요.'
                  : '사진 대신 배색 무늬 탭에서 편물을 꾸밀 수 있어요.',
              )}
            </small>
          </span>
          <ChevronRight />
        </button>
        {photo && (
          <button aria-label={tr('사진 삭제')} onClick={() => void load()}>
            <Trash2 />
          </button>
        )}
      </div>
      {error && <small role="alert">{tr('사진을 열 수 없어요.')}</small>}
      {photo && !usingPhoto && (
        <button className="soft" onClick={() => togglePhoto(true)}>
          {tr('작품 사진 사용')}
        </button>
      )}
      {photo && usingPhoto && (
        <div className="pc-sliders">
          {(['zoom', 'x', 'y'] as const).map((key, i) => (
            <label key={key}>
              {tr(['사진 크기', '가로 위치', '세로 위치'][i])}
              <input
                type="range"
                min={i ? 0 : 1}
                max={i ? 1 : 3}
                step=".01"
                value={crop[key]}
                onChange={(e) => position({ ...crop, [key]: +e.target.value })}
              />
            </label>
          ))}
        </div>
      )}
    </div>,
    <div className="pc-fields">
      <Group label="카드 스타일">
        <div className="pc-designs">
          {designs.map((v, i) => (
            <button key={v} aria-pressed={design === i} onClick={() => style(i)}>
              <span className={'pc-style' + i} style={{ color: colors[color].fill }}>
                <i />
              </span>
              {tr(v)}
            </button>
          ))}
        </div>
      </Group>
      <Group label="색상">
        <div className="pc-colors">
          {colors.map((p, i) => (
            <button
              key={p.name}
              aria-pressed={color === i}
              onClick={() => palette(i)}
              title={tr(p.name)}
              aria-label={tr(p.name)}
              style={{ background: p.fill }}
            >
              {color === i && <Check />}
            </button>
          ))}
        </div>
      </Group>
      <label>
        {tr('카드 글꼴')}
        <select value={font} onChange={(e) => letter(e.target.value as AppFont)}>
          {fonts.map((f) => (
            <option value={f.id} key={f.id}>
              {fontLabel(f)}
            </option>
          ))}
        </select>
      </label>
    </div>,
    <SwatchEditor
      model={swatch}
      base={colors[color].fill}
      hasPhoto={!!photo}
      usingPhoto={usingPhoto}
      togglePhoto={togglePhoto}
    />,
  ]

  return (
    <>
      <nav className="pc-nav">
        <a className="pc-home" href="../../">
          <img alt="" width="34" height="34" src="../../icon.svg" />
          {lang === 'ko' ? '단갈피' : 'Dangalpi'}
        </a>
        <label>
          <Languages />
          <select
            aria-label={tr('언어')}
            value={lang}
            onChange={(e) => {
              setPageLanguage(e.target.value as typeof lang)
              setLang(language())
            }}
          >
            {Object.entries(languages).map(([id, name]) => (
              <option value={id} key={id}>
                {name}
              </option>
            ))}
          </select>
        </label>
        <a className="pc-reader" href="../../">
          {tr('도안 작업실')}
          <ArrowUpRight />
        </a>
      </nav>
      <div className="pc-wrap">
        <div className="pc-title">
          <h1>{tr('뜨개 프로필 만들기')}</h1>
          <p>{tr('닉네임만으로도 충분해요. 좋아하는 것만 골라 나만의 카드를 만들어 보세요.')}</p>
        </div>
        <div className="pc-layout">
          <section className="pc-editor">
            <div className="pc-tabs">
              {['내 소개', '디자인', '배색 무늬'].map((v, i) => (
                <button key={v} aria-pressed={tab === i} onClick={() => select(i)}>
                  {i === 2 ? <Grid2X2 /> : i ? <Palette /> : <UserRound />}
                  {tr(v)}
                </button>
              ))}
              <button
                disabled={empty && !busy && !photo}
                onClick={reset}
                title={tr('입력 비우기')}
                aria-label={tr('입력 비우기')}
              >
                <RotateCcw />
                <span>{tr('입력 비우기')}</span>
              </button>
            </div>
            {options[tab]}
            <a className="pc-jump" href="#card-preview">
              {tr('카드 보기')}
              <ChevronDown />
            </a>
          </section>
          <Preview art={art} empty={empty} busy={busy} />
        </div>
      </div>
    </>
  )
}
function toggle(items: string[], v: string) {
  return items.includes(v) ? items.filter((x) => x !== v) : [...items, v]
}
createRoot(document.getElementById('profile')!).render(<App />)
