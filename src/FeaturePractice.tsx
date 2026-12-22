import { useLayoutEffect, useRef, useState } from 'react'
import { ArrowLeft, Check, Repeat2, RotateCcw } from 'lucide-react'
import { type Lesson } from './features'
import { Modal } from './ui'
import { tr } from './i18n'
import { region, line, status, limit, setRepeats, type Portal } from './model'
import { fitGrid } from './chartFit'
import { cornersOf } from './chartGeometry'
import { PortalPins, pointBox } from './Portals'

export const lessonTitles = {
  portal: '포탈',
  repeat: '반복 횟수',
  shape: '코 늘림·줄임 설정',
  grid: '격자 자동 맞춤',
}

export function FeaturePractice({
  lesson,
  back,
  close,
}: {
  lesson: Lesson
  back: () => void
  close: () => void
}) {
  const [round, reset] = useState(0)
  return (
    <Modal title={tr(lessonTitles[lesson])} close={close}>
      <div className="miniPractice">
        <div className="spread">
          <button className="link" onClick={back}>
            <ArrowLeft size={15} />
            {tr('기능 찾기')}
          </button>
          <button className="link" onClick={() => reset((n) => n + 1)}>
            <RotateCcw size={15} />
            {tr('다시 해보기')}
          </button>
        </div>
        <small>
          {tr('연습 모드')} · {tr('연습한 내용은 저장되지 않아요.')}
        </small>
        <section key={round}>
          {lesson === 'grid' ? (
            <GridLesson />
          ) : lesson === 'portal' ? (
            <PortalLesson />
          ) : (
            <RowLesson shaping={lesson === 'shape'} />
          )}
        </section>
      </div>
    </Modal>
  )
}

function RowLesson({ shaping }: { shaping: boolean }) {
  const [times, setTimes] = useState(2)
  const [delta, change] = useState(2)
  const [done, advance] = useState(0)
  const r = setRepeats(region(0, [0, 0, 1, 1], '', 2), times, false)
  r.initial = 60
  r.done = done
  if (shaping) r.counters = [{ label: '', start: 1, interval: 2, times: 0, delta }]
  const info = status(r)
  const finished = done === limit(r)
  const description = shaping
    ? '늘림이나 줄임을 고르고, 홀수 단에서 코 수가 어떻게 바뀌는지 보세요.'
    : '두 줄을 몇 번 반복할지 고르고 단을 완료해 보세요.'
  return (
    <>
      <p>{tr(description)}</p>
      <div className="miniChoices">
        {(shaping ? [2, -2] : [2, 3, 4]).map((value) => (
          <button
            key={value}
            aria-pressed={value === (shaping ? delta : times)}
            onClick={() => {
              advance(0)
              if (shaping) change(value)
              else setTimes(value)
            }}
          >
            {shaping ? (
              tr(value > 0 ? '코늘림' : '코줄임') + ' ' + (value > 0 ? '+2' : '−2')
            ) : (
              <>
                <Repeat2 size={15} />
                {value}
              </>
            )}
          </button>
        ))}
      </div>
      <div className="miniPaper">
        {[0, 1].map((i) => (
          <div key={i} aria-current={!finished && line(r) === i ? 'step' : undefined}>
            <b>{i + 1}</b>{' '}
            {i === 0
              ? shaping
                ? delta > 0
                  ? 'K1, M1L, …, M1R, K1'
                  : 'K1, SSK, …, K2tog, K1'
                : '*K2, P2*'
              : '*P2, K2*'}
          </div>
        ))}
      </div>
      <output className="spread">
        {tr('누적 {0}단 완료', done)} / {limit(r)}
        {shaping && (
          <b>
            {tr('{0}코', info.before)}
            {!finished && info.delta !== 0 ? ' → ' + tr('{0}코', info.after) : ''}
          </b>
        )}
      </output>
      {finished ? (
        <Success />
      ) : (
        <button className="primary" onClick={() => advance(done + 1)}>
          {tr('{0}단 완료', done + 1)}
        </button>
      )}
    </>
  )
}

function Success() {
  return (
    <strong className="miniSuccess" role="status">
      <Check size={18} />
      {tr('연습 완료')}
    </strong>
  )
}

// A deliberately offset selection on a small colourwork chart. Run the same
// grid fitter as the reader, without loading or saving a user's document.
function Swatch({ canvasRef }: { canvasRef?: React.RefObject<HTMLCanvasElement | null> }) {
  const local = useRef<HTMLCanvasElement>(null)
  const ref = canvasRef ?? local
  useLayoutEffect(() => {
    const ctx = ref.current!.getContext('2d')!
    ctx.fillStyle = '#fffdf8'
    ctx.fillRect(0, 0, 480, 320)
    for (let j = 0; j < 8; j++)
      for (let i = 0; i < 12; i++) {
        const d = Math.abs((i % 6) - 2.5) + Math.abs(j - 3.5)
        ctx.fillStyle = d === 3 ? '#75a18d' : d === 1 ? '#d8855e' : '#fffaf0'
        ctx.fillRect(48 + i * 32, 32 + j * 32, 32, 32)
        ctx.strokeStyle = '#383e35'
        ctx.lineWidth = 2
        ctx.strokeRect(48 + i * 32, 32 + j * 32, 32, 32)
      }
  }, [ref])
  return <canvas aria-label={tr('차트')} ref={ref} width={480} height={320} />
}
function GridLesson() {
  const ref = useRef<HTMLCanvasElement>(null)
  const [result, set] = useState<ReturnType<typeof fitGrid>>()
  const [row, pick] = useState(1)
  const [failed, fail] = useState(false)
  const points = cornersOf([0.09, 0.075, 0.82, 0.83])
  const corners = result?.corners ?? points
  const boundaries = result?.edges ?? Array.from({ length: 9 }, (_, i) => i / 8)
  return (
    <>
      <p>{tr('격자를 맞추고 단을 바꿔 보세요. 강조선이 칸을 따라 움직여요.')}</p>
      <div className="miniGrid">
        <Swatch canvasRef={ref} />
        <svg viewBox="0 0 480 320" aria-hidden>
          {boundaries.slice(0, 8).map((fraction, i) => {
            const point = (a: number, b: number, t: number) =>
              [0, 1]
                .map((j) => (corners[a][j] * (1 - t) + corners[b][j] * t) * (j === 0 ? 480 : 320))
                .join(',')
            const end = boundaries[i + 1]
            return (
              <polygon
                key={i}
                points={[
                  point(0, 3, fraction),
                  point(1, 2, fraction),
                  point(1, 2, end),
                  point(0, 3, end),
                ].join(' ')}
                fill={i === 8 - row ? '#ef6c3866' : 'none'}
                stroke={result ? '#28684d' : '#be4924'}
                strokeWidth={2}
              />
            )
          })}
        </svg>
      </div>
      {failed && <p role="alert">{tr('다시 시도하세요.')}</p>}
      {!result ? (
        <button
          className="primary"
          onClick={() => {
            const fit = fitGrid(ref.current!, points, 8)
            set(fit)
            fail(!fit)
          }}
        >
          {tr('격자 자동 맞춤')}
        </button>
      ) : (
        <>
          <button className="primary" onClick={() => pick((row % 8) + 1)}>
            {tr('{0}단 완료', row)}
          </button>
          {row > 1 && <Success />}
        </>
      )}
    </>
  )
}

function PortalLesson() {
  const [step, visit] = useState(0)
  const chart = step === 1
  const link: Portal = {
    id: 'demo',
    color: 0,
    name: tr('포탈'),
    from: { page: 2, rect: pointBox([0.87, 0.5]) },
    to: { page: 21, rect: pointBox([0.93, 0.12]) },
  }
  return (
    <>
      <p>
        {tr(
          chart
            ? '같은 색의 포탈을 눌러 읽던 줄로 돌아오세요.'
            : '초록색 포탈을 눌러 22쪽 차트로 이동해 보세요.',
        )}
      </p>
      <b>{tr('{0}쪽', chart ? 22 : 3)}</b>
      <div className="miniPortal">
        {chart ? (
          <Swatch />
        ) : (
          <div className="miniPaper">
            <div>1　*K2, P2*</div>
            <div aria-current="step">
              2　{tr('차트')} A · {tr('{0}쪽', 22)}
            </div>
            <div>3　*P2, K2*</div>
          </div>
        )}
        <PortalPins links={[link]} page={chart ? 21 : 2} jump={() => visit(chart ? 2 : 1)} />
      </div>
      {step === 2 && <Success />}
    </>
  )
}
