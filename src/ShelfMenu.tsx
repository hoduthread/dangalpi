import { BookOpen, Copy, FolderInput, Pencil, Trash2 } from 'lucide-react'
import type { Book } from './model'
import { ContextMenu, type MenuAnchor } from './ContextMenu'

export type ShelfAnchor = MenuAnchor & { book: Book }
const actions = [
  ['open', '열기', BookOpen],
  ['rename', '이름 변경', Pencil],
  ['move', '이동', FolderInput],
  ['copy', '사본 생성', Copy],
  ['delete', '삭제', Trash2, true],
] as const
export type ShelfAction = (typeof actions)[number][0]

export function ShelfMenu({
  anchor,
  dismiss,
  pick,
}: {
  anchor: ShelfAnchor
  dismiss: () => void
  pick: (action: ShelfAction) => void
}) {
  return (
    <ContextMenu
      anchor={anchor}
      title={anchor.book.title}
      actions={actions}
      pick={pick}
      dismiss={dismiss}
    />
  )
}
