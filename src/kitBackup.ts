import { importKit, kitBlob, kitLimit, readKit } from './kitData'
import { applyKit, kitSnapshot } from './storage'
import { photoLimit, verifyPhoto } from './photos'

const maxBytes = 300 * 1024 * 1024
export async function backupKit() {
  const { zipSync } = await import('fflate')
  const { rows, photos } = await kitSnapshot()
  const manifest = kitBlob(rows.filter((r) => r.item).map((r) => ({ ...r, clock: { [r.id]: 1 } })))
  const data: Record<string, Uint8Array> = { 'kit.json': new Uint8Array(await manifest.arrayBuffer()) }
  let total = manifest.size
  for (const [sha, photo] of photos) {
    total += photo.size
    if (total > maxBytes) throw new RangeError()
    await verifyPhoto(sha, photo)
    data['photos/' + sha + '.jpg'] = new Uint8Array(await photo.arrayBuffer())
  }
  const file = new Blob([new Uint8Array(zipSync(data, { level: 0 }))], { type: 'application/zip' })
  if (file.size > maxBytes) throw new RangeError()
  const link = document.createElement('a')
  link.href = URL.createObjectURL(file)
  link.download = 'Dangalpi-' + new Date().toISOString().slice(0, 10) + '.kit.zip'
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 30000)
}

export async function restoreKit(file: File) {
  if (file.size > maxBytes) throw new RangeError()
  const { unzipSync, strFromU8 } = await import('fflate')
  let total = 0
  const names = new Set<string>()
  const data = unzipSync(new Uint8Array(await file.arrayBuffer()), {
    filter: (f) => {
      total += f.originalSize
      if (
        total > maxBytes ||
        names.has(f.name) ||
        (f.name === 'kit.json'
          ? f.originalSize > kitLimit
          : !/^photos\/[a-f0-9]{64}\.jpg$/.test(f.name) || f.originalSize > photoLimit)
      )
        throw Error()
      names.add(f.name)
      return true
    },
  })
  const incoming = readKit(strFromU8(data['kit.json'])).map((r) => ({ ...r, clock: { [r.id]: 1 } }))
  const snapshot = await kitSnapshot()
  for (const sha of new Set(incoming.map((r) => r.sha)))
    if (sha) {
      const bytes = data['photos/' + sha + '.jpg']
      if (!bytes) throw Error()
      snapshot.photos.set(sha, await verifyPhoto(sha, new Blob([new Uint8Array(bytes)])))
    }
  const { rows, added } = await importKit(snapshot.rows, incoming, snapshot.writer)
  await applyKit(snapshot, rows)
  return added
}
