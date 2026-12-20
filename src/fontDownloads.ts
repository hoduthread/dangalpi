import { extraFonts, type ExtraFont } from './fonts'

// Vite supplies hashed URLs for both the original Korean files and the new
// families. Only the small typeset samples go in the service worker precache.
const files = import.meta.glob<string>(
  ['./optional-fonts/*.woff2', './fonts/*.woff*', './Griun_Oksooni-Rg.woff2'],
  { eager: true, query: '?url', import: 'default' },
)
const samples = import.meta.glob<string>('./optional-fonts/*.{svg,webp}', {
  eager: true,
  query: '?url',
  import: 'default',
})
const byId = (items: Record<string, string>) =>
  Object.fromEntries(
    Object.entries(items).map(([path, src]) => {
      const name = path
        .split('/')
        .pop()!
        .split('.')[0]
        .replace(/^extra-/, '')
      return [name === 'Griun_Oksooni-Rg' ? 'oksooni' : name, src]
    }),
  )
const fontUrls = byId(files),
  sampleUrls = byId(samples)
export const fontSample = (f: ExtraFont) => sampleUrls[f.id]
const url = (f: ExtraFont) => new URL(fontUrls[f.id], document.baseURI).href
const cacheName = 'dangalpi-optional-fonts-v1'
const loaded = new Map<string, FontFace>()
const requests = new Map<string, Promise<boolean>>()

// These two faces have unusually small Hangul at the same nominal size.
// Limit the line box as well so a larger glyph doesn't stretch the toolbar.
const metrics: Partial<Record<ExtraFont['id'], Record<string, string>>> = {
  dongle: { sizeAdjust: '150%', ascentOverride: '55%', descentOverride: '29%' },
  nanumpenscript: {
    sizeAdjust: '120%',
    ascentOverride: '77%',
    descentOverride: '17%',
    lineGapOverride: '0%',
  },
}

export async function savedFonts() {
  try {
    const cache = await caches.open(cacheName)
    const urls = new Set((await cache.keys()).map((r) => r.url))
    return new Set(extraFonts.filter((f) => urls.has(url(f))).map((f) => f.id))
  } catch {
    return new Set<ExtraFont['id']>()
  }
}

async function load(f: ExtraFont, mode: 'apply' | 'preview' | 'save') {
  const src = url(f)
  let cache: Cache | undefined
  let hit: Response | undefined
  try {
    cache = await caches.open(cacheName)
    hit = await cache.match(src, { ignoreVary: true })
  } catch {
    /* A private browser may block persistent storage. */
  }
  if (hit && (loaded.has(f.id) || mode === 'save')) return true
  if (!hit && mode === 'preview') return false
  if (!cache && mode === 'save') return false
  const response = hit ?? (await fetch(src, { cache: 'no-store' }))
  if (!response.ok) throw Error('Font unavailable')
  const bytes = await response.arrayBuffer()
  if (!loaded.has(f.id)) {
    try {
      const face = await new FontFace(f.family, bytes, {
        ...metrics[f.id],
        weight: 'weight' in f ? f.weight : '400',
        // Saeeum includes empty glyphs for Han characters and ー.
        ...(f.id === 'saeeum'
          ? { unicodeRange: 'U+0000-30FB, U+30FD-33FF, U+A000-F8FF, U+FB00-FFFF' }
          : {}),
      }).load()
      // Don't keep dozens of decoded fonts in memory after a bulk download.
      if (mode !== 'save' && !loaded.has(f.id)) {
        document.fonts.add(face)
        loaded.set(f.id, face)
      }
    } catch (e) {
      if (hit) await cache?.delete(src)
      throw e
    }
  }
  if (hit) return true
  if (!cache) return false
  try {
    await cache.put(
      src,
      new Response(bytes, {
        headers: { 'Content-Type': src.endsWith('.woff') ? 'font/woff' : 'font/woff2' },
      }),
    )
    return true
  } catch {
    return false
  }
}

export function hasLoadedFont(f: ExtraFont) {
  return loaded.has(f.id)
}
// A false result means the selected face is usable only for this session.
export function downloadFont(f: ExtraFont) {
  let pending = requests.get(f.id)
  if (!pending) {
    pending = load(f, 'apply').finally(() => requests.delete(f.id))
    requests.set(f.id, pending)
  }
  return pending
}
export function saveFont(f: ExtraFont) {
  return load(f, 'save')
}
export function previewSavedFont(f: ExtraFont) {
  return requests.get(f.id) ?? load(f, 'preview')
}
export async function removeFont(f: ExtraFont) {
  const cache = await caches.open(cacheName)
  await cache.delete(url(f))
  const face = loaded.get(f.id)
  if (face) document.fonts.delete(face)
  loaded.delete(f.id)
}
