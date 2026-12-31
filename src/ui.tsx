import { tr } from './i18n.ts'
import { Minus, Plus, X, type LucideIcon } from 'lucide-react'
import { useEffect, useRef, type ButtonHTMLAttributes, type ReactNode } from 'react'
import type { Book, Point, Region } from './model'
import type { SizeList } from './pdfSizes'
export type Edit = (change: (b: Book) => void) => void
export type SettingsSection = 'screen' | 'backup' | 'drive'
export type Dialog =
  | { name: 'library'; cloud?: boolean }
  | { name: 'settings'; section?: SettingsSection }
  | {
      name:
        | 'folder'
        | 'help'
        | 'welcome'
        | 'tour'
        | 'note'
        | 'tasks'
        | 'rename'
        | 'measure'
        | 'sectionKind'
        | 'stitchCount'
        | 'stitchReminder'
        | 'scan'
        | 'pattern'
        | 'projectInfo'
        | 'kit'
        | 'tools'
        | 'size'
        | 'fonts'
        | 'feedback'
        | 'news'
        | 'update'
        | 'legacy'
        | 'manage'
        | 'jump'
        | 'recentRows'
        | 'delete'
        | 'log'
    }
  | { name: 'add' | 'text'; folder?: string }
  | { name: 'photoSetup'; files: File[]; folder?: string }
  | { name: 'pdfBundle'; files: File[]; folder?: string }
  | { name: 'pdfSetup'; draft: Book; file: File; sizes?: SizeList }
  | {
      name: 'region'
      index: number
      draft: Region
      selectionSize?: Point
      rising?: boolean
      bands?: Point[]
      preview?: string
      showRepeats?: boolean
      guide?: import('./features').Feature
    }
  | { name: 'completed'; index: number }
  | { name: 'advance'; keyboard: boolean; recentRow?: string }
  | { name: 'path'; x?: number }
  | { name: 'counter'; id?: string }
export type Base = { b: Book; edit: Edit; open: (d: Dialog) => void; notice: (s: string) => void }
export function Icon({
  icon: Icon,
  label,
  size = 19,
  className = '',
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { icon: LucideIcon; label: string; size?: number }) {
  return (
    <button type="button" className={'ico ' + className} title={label} aria-label={label} {...props}>
      <Icon size={size} />
    </button>
  )
}
export function Modal({
  title,
  close,
  children,
  actions,
  wide = false,
}: {
  title: string
  close: () => void
  children: ReactNode
  actions?: ReactNode
  wide?: boolean
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const backdropPress = useRef(false)
  useEffect(() => {
    const d = ref.current!
    d.showModal()
    d.querySelector<HTMLElement>('[data-initial-focus]')?.focus()
    return () => d.close()
  }, [])
  return (
    <dialog
      ref={ref}
      aria-label={title}
      className={wide ? 'wide' : ''}
      onCancel={(e) => {
        e.preventDefault()
        e.stopPropagation()
        close()
      }}
      onPointerDownCapture={(e) => {
        backdropPress.current = e.target === e.currentTarget
      }}
      onPointerCancel={() => {
        backdropPress.current = false
      }}
      onClick={(e) => {
        // A drag from a field onto the backdrop also dispatches a click to the dialog.
        if (backdropPress.current && e.currentTarget === e.target) close()
        backdropPress.current = false
      }}
    >
      <div className="modal">
        <div className="spread modalHead">
          <h2>{title}</h2>
          {actions}
          <Icon icon={X} label={tr('닫기')} onClick={close} />
        </div>
        {children}
        <div id="modalFeedback" />
      </div>
    </dialog>
  )
}
export function Stepper({
  label,
  value,
  change,
  min = 1,
  max = 99999,
}: {
  label: string
  value: number
  change: (n: number) => void
  min?: number
  max?: number
}) {
  return (
    <div className="repeatStepper">
      <Icon
        label={label + ' ' + tr('줄이기')}
        icon={Minus}
        disabled={value <= min}
        onClick={() => change(Math.min(max, value - 1))}
      />
      <input
        aria-label={label}
        type="number"
        inputMode="numeric"
        min={min}
        max={max}
        value={value || ''}
        onFocus={(e) => e.target.select()}
        onChange={(e) => change(+e.target.value)}
      />
      <Icon
        label={label + ' ' + tr('늘리기')}
        icon={Plus}
        disabled={value >= max}
        onClick={() => change(Math.max(min, value + 1))}
      />
    </div>
  )
}

export function NumberField({
  label,
  n,
  change,
  optional = false,
  min = 1,
  max = 99999,
}: {
  label: string
  n: number
  change: (n: number) => void
  optional?: boolean
  min?: number
  max?: number
}) {
  return (
    <label>
      {label}
      <input
        type="number"
        inputMode={min < 0 ? 'text' : 'numeric'}
        min={min}
        max={max}
        placeholder={optional ? tr('선택') : ''}
        value={optional && !n ? '' : n || ''}
        onChange={(e) => change(+e.target.value)}
      />
    </label>
  )
}
