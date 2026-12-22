import test from 'node:test'
import assert from 'node:assert/strict'
import { makeBook } from '../src/model.ts'
import {
  activatePlace,
  addReference,
  deletePlace,
  placeBookmark,
  places,
  validPlaces,
} from '../src/places.ts'

const book = () => makeBook('sample', 'A', 'demo', 'demo.pdf', 3)
const pin = (page) => ({ page, x: 0.5, rect: [0, 0.2, 1, 0.01] })
const ref = (page) => ({ page, rect: [0, 0.1, 0.8, 0.2], expanded: true })

test('portal backups require unique ids and two valid locations, even on a shared page', () => {
  const b = book()
  const link = { id: 'a', name: '몸판', color: 0, from: pin(0), to: ref(2) }
  const valid = (...portals) => validPlaces({ ...b, portals })
  assert.ok(valid(link, { ...link, id: 'b', from: pin(2) }))
  assert.equal(valid(link, link), false)
  for (const change of [
    { name: ' ' },
    { color: 5 },
    { from: null },
    { to: ref(3) },
    { to: { page: 1, rect: [0, 0, 2, 1] } },
  ])
    assert.equal(valid({ ...link, ...change }), false)
})

test('old single bookmarks can be moved, saved, selected and removed without losing other positions', () => {
  const b = book()
  b.pin = pin(0)
  b.reference = ref(0)
  assert.ok(validPlaces(b))
  placeBookmark(b, pin(1), true)
  assert.notEqual(b.pin.name, b.otherPins[0].name)
  b.pin.name = '소매'
  placeBookmark(b, pin(2), false)
  assert.equal(b.pin.name, '소매')
  assert.equal(places(b, 'pin').length, 2)
  b.stitch = true
  activatePlace(b, 'pin', 1)
  assert.equal(b.page, 0)
  assert.equal(b.stitch, false)
  assert.equal(b.otherPins[0].page, 2)
  deletePlace(b, 'pin', 0)
  assert.equal(b.pin.name, '소매')
  deletePlace(b, 'pin', 0)
  assert.ok(!b.pin)
  assert.ok(validPlaces(b))
})
test('switching references preserves the main view and deleting an inactive crop leaves the active one alone', () => {
  const b = book()
  b.page = 2
  b.focus = true
  for (const page of [0, 1, 2]) addReference(b, ref(page))
  activatePlace(b, 'reference', 2)
  assert.equal(b.page, 2)
  assert.ok(b.focus)
  assert.equal(b.reference.page, 0)
  deletePlace(b, 'reference', 1)
  assert.deepEqual(
    places(b, 'reference').map((p) => p.page),
    [0, 1],
  )
  b.reference.expanded = false
  deletePlace(b, 'reference', 0)
  assert.equal(b.reference.expanded, false)
  assert.ok(validPlaces(b))
})
test('restoring rejects invalid and orphaned extra markers and crops', () => {
  const b = book()
  b.pin = pin(1)
  b.reference = ref(0)
  for (const bad of [null, { ...pin(2), name: ' ' }, pin(3), { ...pin(2), x: 1.2 }]) {
    assert.equal(validPlaces({ ...b, otherPins: [bad] }), false)
  }
  for (const bad of [null, { ...ref(1), expanded: 1 }, { ...ref(0), rect: [0, 0, 2, 1] }]) {
    assert.equal(validPlaces({ ...b, otherReferences: [bad] }), false)
  }
  assert.equal(validPlaces({ ...book(), otherPins: [pin(0)] }), false)
})
