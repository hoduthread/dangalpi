import { useLayoutEffect, useRef, useState } from 'react'
import {
  ArrowRight,
  ChevronLeft,
  FolderOpen,
  Highlighter,
  Maximize2,
  PlayCircle,
  Plus,
  StickyNote,
  X,
} from 'lucide-react'
import { guidePath, tr } from './i18n'
import { move } from './model'
import { demo } from './sample'
import { Reader, type Tool } from './Reader'
import { Progress } from './Progress'
import { Icon, Modal, type Edit } from './ui'
import './tour.css'
import { BrowserHint } from './WorkHints'

type Actions = { close: () => void; add: () => void }

export function Welcome({ close, practice, add }: Actions & { practice: () => void }) {
  return (
    <Modal title={tr('단갈피에 오신 걸 환영해요!')} close={close}>
      <div className="welcome">
        <p>{tr('뜨던 단과 코를 기억해 주는 도안 작업실이에요.')}</p>
        <BrowserHint />
        <button className="primary" data-initial-focus onClick={practice}>
          <PlayCircle /> {tr('예시 도안으로 둘러보기')}
        </button>
        <button className="soft" onClick={add}>
          <FolderOpen /> {tr('내 도안 불러오기')}
        </button>
        <div className="welcomeTools">
          <a href="./tools/gauge/">{tr('뜨개 도구')}</a>
          <a href={'./' + guidePath()}>{tr('기능 미리보기')}</a>
        </div>
        <button className="welcomeSkip" onClick={close}>
          {tr('다음부터 표시하지 않기')}
        </button>
      </div>
    </Modal>
  )
}

const steps = ['지금 뜨는 단', '한 단 완료하기', '집중 모드', '도안에 표시하기', '내 도안으로 시작하기']

function instruction(step: number, focus: boolean, tool: Tool) {
  switch (step) {
    case 1:
      return tr('주황색 줄이 지금 뜰 12단이에요. 연습한 내용은 저장되지 않아요.')
    case 2:
      return tr('12단을 다 떴다면 강조된 완료 버튼을 눌러 보세요.')
    case 3:
      return focus ? (
        tr('원하는 줄 수를 골라 보세요. 원문 보기로 전체 도안을 다시 볼 수 있어요.')
      ) : (
        <>
          {tr('13단으로 넘어왔어요.')} <Maximize2 size={16} />{' '}
          {tr('집중 모드를 눌러 지금 뜰 부분만 보세요.')}
        </>
      )
    case 4:
      if (tool === 'highlight') return tr('도안을 톡 누르거나 좌우로 그어 보세요.')
      if (tool === 'sticky') return tr('도안의 빈 곳을 눌러 메모를 붙이고 내용을 적어 보세요.')
      return (
        <>
          <Highlighter size={16} /> {tr('형광펜')} · <StickyNote size={16} /> {tr('붙임 메모')} —{' '}
          {tr('도구를 고르고 도안을 눌러 보세요.')}
        </>
      )
    default:
      return tr('PDF나 사진을 열면 구간을 만들지 않아도 바로 단을 셀 수 있어요.')
  }
}

// Practice in a fresh, in-memory copy. Never call the workspace's save, log or Drive handlers.
export function Tour({ close, add, left }: Actions & { left: boolean }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [step, setStep] = useState(1)
  const [triedFocus, setTriedFocus] = useState(false)
  const [book, setBook] = useState(demo)
  const [tool, setTool] = useState<Tool>('pan')
  const [hint, setHint] = useState('')
  const edit: Edit = (change) =>
    setBook((previous) => {
      const next = structuredClone(previous)
      change(next)
      return next
    })
  useLayoutEffect(() => {
    const el = dialog.current!
    el.showModal()
    return () => el.close()
  }, [])
  useLayoutEffect(() => {
    if (book.focus) setTriedFocus(true)
  }, [book.focus])
  useLayoutEffect(() => {
    const target = step === 2 ? '.actions .primary' : step === 3 ? '.focusBtn' : '.tourNext'
    dialog.current?.querySelector<HTMLButtonElement>(target)?.focus()
  }, [step])

  function visit(next: number) {
    setHint('')
    setTool('pan')
    edit((draft) => {
      if (step === 2 && next === 3) move(draft, 1)
      if (step === 3 && next === 2) move(draft, -1)
      draft.focus = false
    })
    setStep(next)
  }
  const props = { b: book, edit, notice: setHint, open: () => {}, practiceStep: step }
  return (
    <dialog
      ref={dialog}
      className="tourShell"
      aria-label={tr('예시 도안으로 둘러보기')}
      onCancel={(event) => {
        event.preventDefault()
        close()
      }}
    >
      <div className="app tour" data-step={step}>
        <div className="tourGuide">
          <div className="tourHeading">
            <img src="./icon.svg" alt="" width="34" height="34" />
            <div>
              <b>{tr('모스 스웨터')}</b>
              <span>
                {tr('연습 모드')} · {step} / {steps.length}
              </span>
            </div>
          </div>
          <div className="tourCopy" aria-live="polite" aria-atomic="true">
            <h2>{tr(steps[step - 1])}</h2>
            <p>{hint || instruction(step, book.focus, tool)}</p>
          </div>
          <div className="tourButtons">
            {step > 1 && <Icon icon={ChevronLeft} label={tr('이전')} onClick={() => visit(step - 1)} />}
            {step === 5 ? (
              <button className="primary tourNext" onClick={add}>
                <Plus />
                {tr('내 도안 불러오기')}
              </button>
            ) : (
              step !== 2 &&
              (step !== 3 || triedFocus) && (
                <button className="primary tourNext" onClick={() => visit(step + 1)}>
                  {tr('다음')} <ArrowRight size={16} />
                </button>
              )
            )}
          </div>
          <button className="tourExit" onClick={close}>
            {step === 5 ? tr('마치기') : tr('건너뛰기')}
            <X size={16} />
          </button>
          <div className="tourTrack">
            <i style={{ width: (step / steps.length) * 100 + '%' }} />
          </div>
        </div>
        <main className={left ? 'panelLeft' : ''}>
          <Reader
            {...props}
            locked={false}
            tool={tool}
            setTool={(next) => {
              setTool(next)
              setHint('')
            }}
            follow={step}
            editingIndex={0}
          />
          <Progress
            {...props}
            locked
            advance={(action) => {
              if (step === 2 && action === 1) visit(3)
            }}
            select={() => {}}
            go={() => {}}
          />
        </main>
      </div>
    </dialog>
  )
}
