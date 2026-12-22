import { useRef, useState } from 'react'
import { ArrowLeft, ChevronRight, CirclePlay, Search, X } from 'lucide-react'
import { guidePath, tr } from './i18n'
import { Modal } from './ui'
import { topics, type HelpTopic } from './helpTopics'
import { goals, findGoal, shortcut, unavailable, lessonFor, type Feature, type Lesson } from './features'
import type { Book } from './model'
import { FeaturePractice, lessonTitles } from './FeaturePractice'
import './help.css'
import './features.css'

const normalize = (s: string) =>
  s
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[\s·↑↓]/g, '')

const byName = new Map(topics.flatMap((t) => t.entries.map((e) => [e.name, e] as const)))
function searchTopics(query: string, book: Book) {
  const words = query.trim().split(/\s+/).map(normalize)
  const key = normalize(query)
  const group = findGoal(query, normalize)
  if (group && !byName.has(query)) {
    const results = group[1].map((name) => byName.get(name)!)
    const disabled = (name: string) => {
      const action = shortcut(name)
      return Number(!action || !!unavailable(book, action))
    }
    return [
      {
        title: group[0],
        examples: [],
        icon: results[0].icon,
        entries: results
          .sort((a, b) => disabled(a.name) - disabled(b.name))
          .map((e) => ({
            ...e,
            details: [
              e.name === '포탈'
                ? '두 위치를 연결하는 양방향 책갈피예요.'
                : e.name === '페이지 보기 방식'
                  ? '서술과 차트를 나란히 볼 수 있어요.'
                  : e.details[0],
            ],
          })),
      },
    ]
  }
  const titleMatch = (name: string) => Number(normalize(tr(name)).includes(key))
  return topics
    .map((topic) => ({
      ...topic,
      entries: topic.entries
        .filter(({ name, path, details, aliases }) => {
          const content = normalize(
            [tr(name), ...path.map((s) => tr(s)), ...details.map((s) => tr(s)), aliases].join(' '),
          )
          return normalize(tr(topic.title)) === key || words.every((word) => content.includes(word))
        })
        .sort((a, b) => titleMatch(b.name) - titleMatch(a.name)),
    }))
    .filter((topic) => topic.entries.length)
}

type Access = { book: Book; launch: (action: Feature) => void; learn: (lesson: Lesson) => void }
function Actions({ name, book, launch, learn }: Access & { name: string }) {
  const action = shortcut(name)
  if (!action) return null
  const reason = unavailable(book, action)
  const lesson = lessonFor(action)
  return (
    <div className="featureActions">
      {reason ? (
        <small>{reason}</small>
      ) : (
        <button className="soft" onClick={() => launch(action)}>
          {action === 'split' ? tr('다른 쪽 함께 보기') : tr('바로 사용하기')}
          <ChevronRight size={15} />
        </button>
      )}
      {lesson && (
        <button className="link" onClick={() => learn(lesson)}>
          <CirclePlay size={16} />
          {tr('예시로 체험하기')}
        </button>
      )}
    </div>
  )
}
function Entries({ topic, ...access }: { topic: HelpTopic } & Access) {
  return (
    <section className="helpEntries">
      <h3>{tr(topic.title)}</h3>
      {topic.entries.map(({ name, icon: Icon, details, path }) => (
        <article key={name}>
          <span className="helpIcon">
            <Icon size={20} aria-hidden />
          </span>
          <div>
            <div className="helpLocation">{path.map((s) => tr(s)).join(' → ')}</div>
            <h4>{tr(name)}</h4>
            {details.map((line) => (
              <p key={line}>{tr(line)}</p>
            ))}
            <Actions name={name} {...access} />
          </div>
        </article>
      ))}
    </section>
  )
}

export function HelpDialog({
  close,
  practice,
  book,
  launch,
}: { close: () => void; practice: () => void } & Omit<Access, 'learn'>) {
  const [lesson, learn] = useState<Lesson>()
  const access = { book, launch, learn }
  const [topic, select] = useState<HelpTopic>()
  const [query, setQuery] = useState('')
  const input = useRef<HTMLInputElement>(null)
  const body = useRef<HTMLDivElement>(null)
  const back = useRef<HTMLButtonElement>(null)
  const lastTopic = useRef<HelpTopic | undefined>(undefined)
  const homeButton = useRef<HTMLButtonElement>(null)
  const results = query.trim() ? searchTopics(query, book) : null
  const count = results?.reduce((n, t) => n + t.entries.length, 0) ?? 0
  const home = !topic && !results
  if (lesson) return <FeaturePractice lesson={lesson} back={() => learn(undefined)} close={close} />
  return (
    <Modal title={tr('단갈피 사용법')} close={close} wide>
      <div className="helpSearch">
        <Search size={18} aria-hidden />
        <input
          type="search"
          ref={input}
          aria-label={tr('버튼 이름이나 기능 검색')}
          placeholder={tr('무엇을 하고 싶으세요?')}
          value={query}
          onChange={(e) => {
            setQuery(e.target.value)
            body.current?.scrollTo(0, 0)
          }}
          onKeyDown={(e) => {
            if (e.key === 'Escape' && query && !e.nativeEvent.isComposing) {
              e.preventDefault()
              setQuery('')
            }
          }}
        />
        {query && (
          <button
            type="button"
            aria-label={tr('검색어 지우기')}
            onClick={() => {
              setQuery('')
              input.current?.focus()
            }}
          >
            <X size={17} />
          </button>
        )}
      </div>
      {!home && (
        <div className="helpNav">
          <button
            ref={back}
            onClick={() => {
              select(undefined)
              setQuery('')
              requestAnimationFrame(() => homeButton.current?.focus())
            }}
          >
            <ArrowLeft size={16} />
            {tr('도움말 목차')}
          </button>
          <span role="status">{results && tr('도움말 {0}개', count)}</span>
        </div>
      )}
      <div className="helpBody" key={results ? 'search' : (topic?.title ?? 'home')} ref={body}>
        {home && (
          <>
            <section className="featureGoals">
              <h3>{tr('기능 찾기')}</h3>
              {goals.map(([title, names]) => {
                const Glyph = byName.get(names[0])!.icon
                return (
                  <button
                    key={title}
                    onClick={() => {
                      setQuery(tr(title))
                      requestAnimationFrame(() => back.current?.focus())
                    }}
                  >
                    <Glyph size={17} />
                    {tr(title)}
                  </button>
                )
              })}
            </section>
            <details className="featureLessons">
              <summary>{tr('기능별 체험')}</summary>
              <div className="featureActions">
                {(Object.keys(lessonTitles) as Lesson[]).map((key) => (
                  <button className="soft" key={key} onClick={() => learn(key)}>
                    <CirclePlay size={15} />
                    {tr(lessonTitles[key])}
                  </button>
                ))}
              </div>
            </details>
            <div className="helpStart">
              <strong>{tr('처음이신가요?')}</strong>
              <p>
                {tr(
                  '도안을 열고 읽을 줄을 누르세요. 단 완료로 단수를 세고, 표시도 함께 옮기려면 구간을 지정하세요.',
                )}
              </p>
              <p>{tr('휴대폰에서는 더보기에서 펜과 포탈을, 보기에서 확대와 전체화면을 찾을 수 있어요.')}</p>
              <div className="helpStartActions">
                <button onClick={practice}>
                  <CirclePlay />
                  {tr('예시 도안으로 둘러보기')} <ChevronRight />
                </button>
                <a href={'./' + guidePath()} target="_blank" rel="noopener noreferrer">
                  {tr('기능 미리보기')} <ChevronRight />
                </a>
              </div>
            </div>
            <nav className="helpTopics" aria-label={tr('도움말 목차')}>
              {topics.map((item) => (
                <button
                  key={item.title}
                  ref={(lastTopic.current ?? topics[0]) === item ? homeButton : undefined}
                  aria-label={tr(item.title)}
                  onClick={() => {
                    lastTopic.current = item
                    select(item)
                    requestAnimationFrame(() => back.current?.focus())
                  }}
                >
                  <item.icon size={20} aria-hidden />
                  <b>{tr(item.title)}</b>
                  <ChevronRight size={15} aria-hidden />
                  <span>{item.examples.map((s) => tr(s)).join(' · ')}</span>
                </button>
              ))}
            </nav>
          </>
        )}
        {results ? (
          results.length ? (
            results.map((item) => <Entries key={item.title} topic={item} {...access} />)
          ) : (
            <div className="helpEmpty" role="status">
              <Search size={24} />
              {tr('검색 결과가 없어요.')}
            </div>
          )
        ) : (
          topic && <Entries topic={topic} {...access} />
        )}
      </div>
    </Modal>
  )
}
