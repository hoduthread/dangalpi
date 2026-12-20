import { useRef, useState } from 'react'
import { ArrowLeft, ChevronRight, CirclePlay, Search, X } from 'lucide-react'
import { guidePath, tr } from './i18n'
import { Modal } from './ui'
import { topics, type HelpTopic } from './helpTopics'
import './help.css'

const normalize = (s: string) =>
  s
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[\s·↑↓]/g, '')

function searchTopics(query: string) {
  const words = query.trim().split(/\s+/).map(normalize)
  const key = normalize(query)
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

function Entries({ topic }: { topic: HelpTopic }) {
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
          </div>
        </article>
      ))}
    </section>
  )
}

export function HelpDialog({ close, practice }: { close: () => void; practice: () => void }) {
  const [topic, select] = useState<HelpTopic>()
  const [query, setQuery] = useState('')
  const input = useRef<HTMLInputElement>(null)
  const body = useRef<HTMLDivElement>(null)
  const back = useRef<HTMLButtonElement>(null)
  const lastTopic = useRef<HelpTopic | undefined>(undefined)
  const homeButton = useRef<HTMLButtonElement>(null)
  const results = query.trim() ? searchTopics(query) : null
  const count = results?.reduce((n, t) => n + t.entries.length, 0) ?? 0
  const home = !topic && !results
  return (
    <Modal title={tr('단갈피 사용법')} close={close} wide>
      <div className="helpSearch">
        <Search size={18} aria-hidden />
        <input
          type="search"
          ref={input}
          aria-label={tr('버튼 이름이나 기능 검색')}
          placeholder={tr('버튼 이름이나 기능 검색')}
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
            <div className="helpStart">
              <strong>{tr('처음이신가요?')}</strong>
              <p>
                {tr(
                  '도안을 열고 읽을 줄을 누르세요. 단 완료로 단수를 세고, 표시도 함께 옮기려면 구간을 지정하세요.',
                )}
              </p>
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
            results.map((item) => <Entries key={item.title} topic={item} />)
          ) : (
            <div className="helpEmpty" role="status">
              <Search size={24} />
              {tr('검색 결과가 없어요.')}
            </div>
          )
        ) : (
          topic && <Entries topic={topic} />
        )}
      </div>
    </Modal>
  )
}
