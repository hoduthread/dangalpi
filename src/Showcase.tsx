import { useEffect, useRef, useState } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  Check,
  ChevronDown,
  FileText,
  Grid2X2,
  Layers,
  type LucideIcon,
  Pause,
  Play,
  RotateCcw,
} from 'lucide-react'
import { tr } from './i18n'
import { topics, type HelpEntry } from './helpTopics'
import { repeatPlan, repeatStep } from './repeats'
import { motifRow } from './motifs'

const textScenes = [
  ['줄 따라가기', '한 단을 완료하면 다음 지시문으로 표시가 내려가요.'],
  ['줄 묶기', '두 줄에 걸친 설명을 묶으면 한 번에 한 단씩 넘어가요.'],
  ['부분 반복', '2~3단만 세 번 반복한 뒤 4단으로 넘어가요.'],
  ['코 증감', '늘림단마다 작업 알림과 바뀔 코 수를 확인하세요.'],
  ['사이즈 표', '사이즈를 눌러 단춧구멍 위치가 어떻게 달라지는지 확인해 보세요.'],
]
const chartScenes = [
  ['읽는 방향', '아래에서 위로, 평면뜨기는 단마다 화살표가 바뀌어요.'],
  ['가로 반복', '초록 테두리는 지금 뜨는 무늬, 진한 칸은 다음 코예요.'],
  ['코 마커', '멈춘 코를 눌러 세로선을 옮겨 보세요.'],
  ['무늬 추적', '한 단을 넘길 때마다 두 무늬가 각자의 주기로 돌아가요.'],
  ['격자 따라가기', '왼쪽이나 오른쪽을 선택하면 연결된 칸만 따라가요.'],
]
const sampleSizes = ['S', 'M', 'L', 'XL']
function SizeTable({ step, move }: { step: number; move: (n: number) => void }) {
  return (
    <div className="writtenPaper">
      <table className="sizeSample" aria-label={tr('단춧구멍 위치 (cm)')}>
        <thead>
          <tr>
            <th scope="col">#</th>
            {sampleSizes.map((s, i) => (
              <th scope="col" key={s}>
                <button aria-pressed={i === step} onClick={() => move(i)}>
                  {s}
                </button>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {[6, 14, 22, 30].map((at, j) => (
            <tr key={at}>
              <th scope="row">{j + 1}</th>
              {sampleSizes.map((s, i) => (
                <td key={s} className={i === step ? 'selectedSize' : ''}>
                  {at + i * (j + 1)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      <div className="paperLegend">
        {sampleSizes[step]}
        <span>{tr('단춧구멍 위치 (cm)')}</span>
      </div>
    </div>
  )
}
const part = { rows: 6, times: 1, repeatRanges: [{ from: 2, to: 3, times: 3 }] }
const instructions = [
  '모든 코를 겉뜨기로 뜹니다.',
  '모든 코를 안뜨기로 뜹니다.',
  '겉 2코, 안 2코를 반복합니다.',
  '겉 1코, 안 1코를 반복합니다.',
  '모든 코를 겉뜨기로 뜹니다.',
  '모든 코를 안뜨기로 뜹니다.',
]

function Written({ scene, step }: { scene: number; step: number }) {
  const repeat = scene === 2 ? repeatStep(part, step) : undefined
  const source = repeat ? repeat.source - 1 : step
  const wrapped = scene === 1
  const before = 36 + 2 * Math.floor((step + 1) / 2)
  return (
    <div className="writtenPaper">
      <div className="textSample" style={{ '--count': wrapped ? 7 : 6 } as React.CSSProperties}>
        <div
          className="lineLight"
          style={{
            top: ((source + Number(wrapped && source > 2)) * 100) / (wrapped ? 7 : 6) + '%',
            height: ((wrapped && source === 2 ? 2 : 1) * 100) / (wrapped ? 7 : 6) + '%',
          }}
        />
        {instructions.map((copy, i) => (
          <div
            key={i}
            className={
              'instruction' +
              (source === i ? ' now' : '') +
              (scene === 2 && [1, 2].includes(i) ? ' repeated' : '') +
              (wrapped && i === 2 ? ' wrapped' : '')
            }
          >
            <b>{tr('{0}단', i + 1)}</b>
            <span>
              {wrapped && i === 2 ? (
                <>
                  {tr('마지막 2코 전까지 겉뜨기,')}
                  <br />
                  {tr('남은 2코는 안뜨기로 뜹니다.')}
                </>
              ) : (
                tr(scene === 3 && i % 2 === 0 ? '양쪽에서 한 코씩 늘립니다.' : copy)
              )}
            </span>
            {scene === 2 && i === 1 && <i>×3</i>}
            {scene === 3 && i % 2 === 0 && <i>+2</i>}
          </div>
        ))}
      </div>
      <div className="paperLegend">
        {repeat ? (
          <>
            {tr('{0}단', step + 1)} / {repeatPlan(part).total}
            {repeat.pass > 0 && (
              <span>
                {tr('반복')} {repeat.pass} / {repeat.times}
              </span>
            )}
          </>
        ) : scene === 3 ? (
          <>{step % 2 === 0 ? tr('{0}코 → {1}코', before, before + 2) : tr('{0}코', before)}</>
        ) : wrapped ? (
          tr('{0}줄 → {1}단', 7, 6)
        ) : (
          <>
            {tr('{0}단', step + 1)} / 6 <span>{tr(step % 2 ? '안면 WS' : '겉면 RS')}</span>
          </>
        )}
      </div>
    </div>
  )
}

const columns = 18
const chartRows = 8
// An original mirror-image lace swatch. Each yarn over is paired with a decrease.
const motif = ['------', '/o  o\\', '      ', ' /oo\\ ', '      ', '/o  o\\', '      ', '------']
function Stitch({ symbol }: { symbol: string }) {
  if (symbol === 'o') return <circle cx="10" cy="10" r="4.1" />
  if (symbol === '-') return <path d="M6 10h8" />
  if (symbol === '/') return <path d="m6 15 8-10m-4 5 4 5" />
  if (symbol === '\\') return <path d="m6 5 8 10m-4-5-4 5" />
  return null
}
const grid = Array.from({ length: chartRows }, (_, i) => (
  <g key={i} transform={'translate(0 ' + i * 20 + ')'}>
    {Array.from({ length: columns }, (_, j) => (
      <g key={j} transform={'translate(' + j * 20 + ' 0)'}>
        <Stitch symbol={motif[i][j % 6]} />
      </g>
    ))}
  </g>
))
// Two separate, mirrored pieces. The gap stays empty as the guide moves up.
function SplitChart({ step, move }: { step: number; move: (n: number) => void }) {
  const [side, pick] = useState(1)
  const rtl = step % 2 === 0
  const gap = [5, 5, 4, 4, 3, 3, 2, 2]
  return (
    <div className="chartPaper">
      <div className="gridStage">
        <svg viewBox="-24 -3 408 166" className="gridChart" aria-hidden="true">
          {gap.map((inset, i) => {
            const count = columns / 2 - inset
            return (
              <g key={i} transform={'translate(0 ' + (chartRows - 1 - i) * 20 + ')'}>
                {[0, 1].map((k) => {
                  const x = k ? (columns - count) * 20 : 0
                  const active = step === i && side === k
                  return (
                    <g key={k} transform={'translate(' + x + ' 0)'}>
                      {Array.from({ length: count }, (_, j) => (
                        <g key={j} transform={'translate(' + j * 20 + ' 0)'}>
                          <rect
                            width="20"
                            height="20"
                            fill={active ? '#c9e3cd' : '#fffefa'}
                            stroke="#aaa99b"
                            strokeWidth=".85"
                          />
                          {(j + i) % 3 === 0 && <path d="M6 10h8" stroke="#454c42" strokeWidth="1.6" />}
                        </g>
                      ))}
                      {active && (
                        <>
                          <rect
                            width={count * 20}
                            height="20"
                            fill="none"
                            stroke="#286447"
                            strokeWidth="2"
                          />
                          <path
                            d="M0 10L9 3V17Z"
                            fill="#c84d2b"
                            transform={
                              rtl ? 'translate(' + (count * 20 + 3) + ' 0)' : 'translate(-3 0) scale(-1 1)'
                            }
                          />
                        </>
                      )}
                    </g>
                  )
                })}
                <text
                  x="180"
                  y="15"
                  textAnchor="middle"
                  fontSize="14"
                  fontWeight={step === i ? 800 : 500}
                  fill={step === i ? '#265f43' : '#757970'}
                >
                  {i + 1}
                </text>
              </g>
            )
          })}
        </svg>
      </div>
      <div className="paperLegend splitLegend">
        {['왼쪽', '오른쪽'].map((label, i) => (
          <button
            key={label}
            aria-pressed={side === i}
            onClick={() => {
              pick(i)
              move(step)
            }}
          >
            {tr(label)}
          </button>
        ))}
        {tr('{0}단', step + 1)}
        {rtl ? <ArrowLeft size={16} /> : <ArrowRight size={16} />}
      </div>
    </div>
  )
}
function Chart({ scene, step, move }: { scene: number; step: number; move: (n: number) => void }) {
  if (scene === 4) return <SplitChart step={step} move={move} />
  const across = scene === 1
  const marker = scene === 2
  const row = across ? 5 : marker ? 3 : (step % chartRows) + 1
  const y = (chartRows - row) * 20
  const rtl = row % 2 === 1
  const col = columns - 1 - step
  const Direction = rtl ? ArrowLeft : ArrowRight
  return (
    <div className="chartPaper">
      <div className="gridStage">
        <svg viewBox="-27 -2 414 164" className="gridChart" aria-hidden="true">
          <rect width="360" height="160" fill="#fffefa" />
          <rect className="movable" x="0" y={y} width="360" height="20" fill="#daecdf" />
          <path
            d={
              Array.from({ length: columns + 1 }, (_, j) => 'M' + j * 20 + ' 0v160').join('') +
              Array.from({ length: 9 }, (_, i) => 'M0 ' + 20 * i + 'h360').join('')
            }
            stroke="#aaa99b"
            strokeWidth=".85"
          />
          <g stroke="#44483e" strokeWidth="1.6" strokeLinecap="round" fill="none">
            {grid}
          </g>
          {Array.from({ length: chartRows }, (_, i) => (
            <text
              key={i}
              x={i % 2 ? 373 : -13}
              y={14 + i * 20}
              textAnchor="middle"
              fontSize="12"
              fontWeight={chartRows - i === row ? 800 : 500}
              fill={chartRows - i === row ? '#2a6746' : '#757970'}
            >
              {chartRows - i}
            </text>
          ))}
          <rect
            className="movable"
            x="0"
            y={y}
            width="360"
            height="20"
            fill="none"
            stroke="#38805b"
            strokeWidth="1.8"
          />
          {across && (
            <>
              <rect
                className="movable"
                x={Math.floor(col / 6) * 120}
                y={y}
                width="120"
                height="20"
                fill="#57976633"
                stroke="#205f43"
                strokeWidth="2.5"
              />
              <rect className="movable" x={col * 20} y={y} width="20" height="20" fill="#215d45" />
              <g
                transform={'translate(' + col * 20 + ' ' + y + ')'}
                stroke="white"
                strokeWidth="1.5"
                fill="none"
              >
                <Stitch symbol={motif[chartRows - row][col % 6]} />
              </g>
            </>
          )}
          {marker && (
            <g className="pinLine" style={{ transform: 'translateX(' + (col * 20 + 10) + 'px)' }}>
              <path d="M0 0v160" stroke="#096f69" strokeWidth="2.5" />
              <circle cx="0" cy={y + 10} r="5" fill="#096f69" stroke="white" strokeWidth="2" />
            </g>
          )}
        </svg>
        {marker && (
          <input
            type="range"
            className="markerSlide"
            aria-label={tr('코 마커')}
            min={1}
            max={columns}
            value={step + 1}
            dir="rtl"
            onChange={(e) => move(+e.target.value - 1)}
          />
        )}
      </div>
      <div className="paperLegend">
        {scene === 3 ? (
          [4, 6].map((rows, i) => (
            <span key={i}>
              {tr(i ? '무늬 B' : '무늬 A')}　{motifRow({ name: '', rows, first: 1 }, step)} / {rows}
            </span>
          ))
        ) : (
          <>
            {tr('{0}단', row)} <Direction size={16} />{' '}
            <span>
              {across
                ? tr('무늬 {0}/{1}', Math.floor(step / 6) + 1, 3)
                : marker
                  ? tr('{0}번째 코', step + 1)
                  : tr(rtl ? '오른쪽에서 왼쪽으로' : '왼쪽에서 오른쪽으로')}
            </span>
          </>
        )}
      </div>
    </div>
  )
}

function Demo({ chart = false }: { chart?: boolean }) {
  const title = tr(chart ? '차트 도안' : '서술 도안')
  const modes = chart ? chartScenes : textScenes
  const [scene, select] = useState(0)
  const [step, setStep] = useState(chart ? 2 : 1)
  const [playing, play] = useState(() => !matchMedia('(prefers-reduced-motion: reduce)').matches)
  const [onScreen, visible] = useState(false)
  const host = useRef<HTMLElement>(null)
  const stitch = chart && (scene === 1 || scene === 2)
  const sizes = !chart && scene === 4
  const length = sizes
    ? sampleSizes.length
    : chart
      ? stitch
        ? columns
        : scene === 3
          ? 24
          : chartRows
      : scene === 2
        ? repeatPlan(part).total
        : instructions.length
  useEffect(() => {
    const observer = new IntersectionObserver(([e]) => visible(e.isIntersecting), { threshold: 0.25 })
    observer.observe(host.current!)
    return () => observer.disconnect()
  }, [])
  useEffect(() => {
    if (!playing || !onScreen) return
    const timer = window.setInterval(
      () => {
        if (!document.hidden) setStep((n) => (n + 1) % length)
      },
      stitch ? 690 : chart ? 2100 : 2350,
    )
    return () => clearInterval(timer)
  }, [onScreen, playing, length, stitch, scene, chart])
  const jump = (n: number) => {
    play(false)
    setStep((n + length) % length)
  }
  const Icon = chart ? Grid2X2 : FileText
  const Toggle = playing ? Pause : Play
  return (
    <article className={chart ? 'demo chartDemo' : 'demo textDemo'} ref={host} aria-label={title}>
      <div className="demoHead">
        <Icon size={23} strokeWidth={1.8} />
        <h2>{title}</h2>
        <button
          className="replay"
          title={tr(playing ? '예시 일시정지' : '예시 재생')}
          aria-label={tr(playing ? '예시 일시정지' : '예시 재생')}
          onClick={() => play(!playing)}
        >
          <Toggle size={15} fill="currentColor" />
        </button>
      </div>
      <div className="sceneSelect" role="group" aria-label={title}>
        {modes.map(([label], i) => (
          <button
            key={label}
            aria-pressed={scene === i}
            onClick={() => {
              select(i)
              setStep((chart ? [2, 2, 5, 4, 0] : [1, 2, 2, 0, 1])[i])
            }}
          >
            {tr(label)}
          </button>
        ))}
      </div>
      <div className="paper">
        {chart ? (
          <Chart scene={scene} step={step} move={jump} />
        ) : sizes ? (
          <SizeTable step={step} move={jump} />
        ) : (
          <Written scene={scene} step={step} />
        )}
        <div className="paperActions">
          <button
            className="prev"
            aria-label={tr(sizes ? '이전 사이즈' : stitch ? '한 코 빼기' : '한 단 되돌리기')}
            onClick={() => jump(step - 1)}
          >
            <RotateCcw size={16} />
          </button>
          <button className="step" onClick={() => jump(step + 1)}>
            {sizes ? <ArrowRight size={17} /> : <Check size={17} />}
            {tr(sizes ? '다음 사이즈' : stitch ? '한 코 진행' : '다음 단으로')}
          </button>
        </div>
      </div>
      <p className="caption">{tr(modes[scene][1])}</p>
    </article>
  )
}

// The directory shares the in-app help text and icons. Any new entries that
// are not specific to a reading style stay in their original topic.
const directory = topics.flatMap((t) => t.entries)
const byName = (names: string[]) =>
  names.flatMap((name) => directory.filter((entry) => entry.name === name))
const sections = [
  {
    title: '서술 도안 읽기',
    icon: FileText,
    lead: '한 단이 길어도, 같은 설명이 여러 번 나와도 원하는 순서로 읽어요.',
    entries: byName([
      '한 단으로 묶기',
      '단별 원문 지정',
      '부분 반복',
      '반복 횟수',
      '마지막 반복 단수',
      '참고 창에도 단별 원문 지정',
      '내 사이즈',
      '사이즈 표',
      '글 도안 입력',
    ]),
  },
  {
    title: '차트 도안 읽기',
    icon: Grid2X2,
    lead: '단과 코의 위치를 표시하고 여러 무늬를 함께 따라가요.',
    entries: byName([
      '차트 ↑',
      '차트 단수',
      '격자 따라가기',
      '방향 반전',
      '코 마커',
      '가로 무늬 반복',
      '무늬 함께 보기',
      '모든 차트',
      '네 모서리 맞춤',
      '기호 사전',
      '참고 고정',
    ]),
  },
]
const used = new Set(sections.flatMap((g) => g.entries))
const shared = topics.map((t) => ({ ...t, entries: t.entries.filter((e) => !used.has(e)) }))
const group = (title: string) => shared.find((t) => t.title === title)!
const common = [
  {
    title: '구간과 단수',
    icon: Layers,
    entries: [...group('구간과 반복').entries, ...group('작업 관리').entries],
  },
  ...shared.filter((t) => !['구간과 반복', '작업 관리'].includes(t.title)),
]
function Collection({
  title,
  icon: Icon,
  lead,
  entries,
}: {
  title: string
  icon: LucideIcon
  lead?: string
  entries: HelpEntry[]
}) {
  const [selected, set] = useState<HelpEntry>()
  return (
    <section className="collection">
      <h3>
        <Icon aria-hidden size={21} />
        {tr(title)}
      </h3>
      {lead && <p>{tr(lead)}</p>}
      <div className="features">
        {entries.map((entry) => {
          const EntryIcon = entry.icon
          return (
            <button
              key={entry.name}
              aria-expanded={entry === selected}
              onClick={() => set(selected === entry ? undefined : entry)}
            >
              <EntryIcon aria-hidden size={16} />
              {tr(entry.name)}
              <ChevronDown size={13} aria-hidden />
            </button>
          )
        })}
      </div>
      {selected && (
        <div className="featureDetail" role="region" aria-label={tr(selected.name)}>
          <small>
            {selected.path.map((s) => tr(s)).join(' → ')} → {tr(selected.name)}
          </small>
          {selected.details.map((key) => (
            <p key={key}>{tr(key)}</p>
          ))}
        </div>
      )}
    </section>
  )
}

export function Showcase({ chartFirst = false }: { chartFirst?: boolean }) {
  const [chart, choose] = useState(chartFirst)
  useEffect(() => {
    if (['#features', '#preview', '#save'].includes(location.hash))
      document.getElementById(location.hash.slice(1))?.scrollIntoView()
  }, [])
  return (
    <>
      <section id="preview" aria-label={tr('기능 미리보기')}>
        <div className="switchPreview" role="group" aria-label={tr('기능 미리보기')}>
          <button aria-pressed={!chart} onClick={() => choose(false)}>
            <FileText size={17} />
            {tr('서술 도안')}
          </button>
          <button aria-pressed={chart} onClick={() => choose(true)}>
            <Grid2X2 size={17} />
            {tr('차트 도안')}
          </button>
        </div>
        <div className="demos" data-chart={chart}>
          <Demo />
          <Demo chart />
        </div>
      </section>
      <section id="features">
        <h2>{tr('전체 기능')}</h2>
        <p>{tr('원하는 기능을 눌러 사용법과 메뉴 위치를 확인하세요.')}</p>
        <div className="collections">
          {sections.map((group) => (
            <Collection key={group.title} {...group} />
          ))}
        </div>
        <h2>{tr('자주 쓰는 공통 기능')}</h2>
        <div className="shared">
          {common.map((group) => (
            <Collection key={group.title} {...group} />
          ))}
        </div>
      </section>
    </>
  )
}
