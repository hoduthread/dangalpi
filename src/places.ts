import { tr } from './i18n.ts'
import { validBox } from './links.ts'
import { removeBookmark, type Book, type Bookmark, type ReferenceArea, type SavedPlace } from './model.ts'

export type PlaceKind = 'pin' | 'reference'
export const nameLimit = 60

// Index zero is always the active item. Switching does not copy or discard a saved position.
export function places(book: Book, kind: PlaceKind): SavedPlace[] {
  const active = book[kind]
  if (!active) return []
  return [active, ...((kind === 'pin' ? book.otherPins : book.otherReferences) ?? [])]
}

function defaultName(kind: PlaceKind, n: number) {
  return tr(kind === 'pin' ? '책갈피 {0}' : '참고 자료 {0}', n)
}

export function placeName(place: SavedPlace, kind: PlaceKind) {
  return place.name || defaultName(kind, 1)
}

function nextName(book: Book, kind: PlaceKind) {
  const names = new Set(places(book, kind).map((place) => placeName(place, kind)))
  let n = 1
  while (names.has(defaultName(kind, n))) n++
  return defaultName(kind, n)
}

export function placeBookmark(book: Book, pin: Bookmark, add: boolean) {
  const old = book.pin
  if (old && add) {
    old.name ||= placeName(old, 'pin')
    pin.name = nextName(book, 'pin')
    ;(book.otherPins ??= []).unshift(old)
  } else if (old?.name) pin.name = old.name
  book.pin = pin
}

export function addReference(book: Book, area: ReferenceArea) {
  if (book.reference) {
    book.reference.name ||= placeName(book.reference, 'reference')
    area.name = nextName(book, 'reference')
    ;(book.otherReferences ??= []).unshift(book.reference)
  }
  book.reference = area
}

export function activatePlace(book: Book, kind: PlaceKind, index: number) {
  if (kind === 'pin' && book.pin) {
    if (index) {
      const [pin] = book.otherPins!.splice(index - 1, 1)
      book.otherPins!.unshift(book.pin)
      book.pin = pin
      book.stitch = false
    }
    book.page = book.pin.page
    book.focus = false
  } else if (kind === 'reference' && book.reference) {
    if (index) {
      const [area] = book.otherReferences!.splice(index - 1, 1)
      book.otherReferences!.unshift(book.reference)
      book.reference = area
    }
    book.reference.expanded = true
  }
}

export function deletePlace(book: Book, kind: PlaceKind, index: number) {
  if (index) {
    const others = kind === 'pin' ? book.otherPins : book.otherReferences
    others?.splice(index - 1, 1)
  } else if (kind === 'pin') removeBookmark(book)
  else {
    const expanded = book.reference?.expanded
    book.reference = book.otherReferences?.shift()
    if (book.reference) book.reference.expanded = !!expanded
  }
}

export function validPlaces(book: Book) {
  if (book.portals !== undefined) {
    if (!Array.isArray(book.portals)) return false
    const ids = new Set<string>()
    for (const link of book.portals) {
      if (
        !link ||
        typeof link.id !== 'string' ||
        !link.id ||
        ids.has(link.id) ||
        typeof link.name !== 'string' ||
        !link.name.trim() ||
        link.name.length > nameLimit ||
        !Number.isInteger(link.color) ||
        link.color < 0 ||
        link.color > 4
      )
        return false
      ids.add(link.id)
      for (const end of [link.from, link.to]) {
        if (
          !end ||
          !Number.isInteger(end.page) ||
          end.page < 0 ||
          end.page >= book.pages ||
          !validBox(end.rect)
        )
          return false
      }
    }
  }
  for (const kind of ['pin', 'reference'] as const) {
    const others = kind === 'pin' ? book.otherPins : book.otherReferences
    if (others !== undefined && (!Array.isArray(others) || (others.length && !book[kind]))) return false
    if (book[kind] !== undefined && !book[kind]) return false
    for (const item of places(book, kind)) {
      if (
        !item ||
        !Number.isInteger(item.page) ||
        item.page < 0 ||
        item.page >= book.pages ||
        !validBox(item.rect)
      )
        return false
      if (
        item.name !== undefined &&
        (typeof item.name !== 'string' || !item.name.trim() || item.name.length > nameLimit)
      )
        return false
      if (kind === 'pin') {
        const x = (item as Bookmark).x
        const u = (item as Bookmark).chartU
        if (u !== undefined && (!Number.isFinite(u) || u < 0 || u > 1)) return false
        if (!Number.isFinite(x) || x < 0 || x > 1) return false
      } else {
        const { expanded, turn } = item as ReferenceArea
        if (typeof expanded !== 'boolean' || (turn !== undefined && ![0, 1, 2, 3].includes(turn)))
          return false
      }
    }
  }
  return true
}
