import { createHash, randomUUID } from 'node:crypto'
import { extname } from 'node:path'
import { strFromU8, unzipSync } from 'fflate'
import transit from 'transit-js'
import { toDay } from '../core/schedule.ts'
import type { Card, Deck, Review, Template } from '../core/types.ts'

export type MochiFile = { decks: Deck[]; cards: Card[]; templates: Template[]; media: Map<string, Uint8Array> }

type Raw = Record<string, any>

/** Turns Transit values into plain objects, arrays and strings. */
function plain(v: any): any {
  if (v === null || typeof v !== 'object' || v instanceof Date) return v
  if (Array.isArray(v)) return v.map(plain)
  if (transit.isKeyword(v)) return v.toString().slice(1)
  if (transit.isSymbol(v)) return v.toString()
  if (transit.isSet(v)) return Array.from(v.values(), plain)
  if (transit.isMap(v)) return Object.fromEntries(Array.from(v.entries(), ([k, x]: any) => [String(plain(k)), plain(x)]))
  if (transit.isTaggedValue(v)) return plain(v.rep)
  return Number(v)
}

const date = (ms: unknown) => new Date(Number(ms))
const list = (v: unknown): Raw[] => (Array.isArray(v) ? v : [])
const time = (v: unknown, fallback: number) => (v instanceof Date ? v.getTime() : fallback)
const byPos = (a: Raw, b: Raw) => (String(a.pos ?? '') < String(b.pos ?? '') ? -1 : 1)

const reviews = (v: unknown): Review[] =>
  list(v)
    .filter((r) => r.date instanceof Date && r.due instanceof Date)
    .map((r) => ({
      date: toDay(r.date),
      due: toDay(r.due),
      interval: r.interval ?? undefined,
      remembered: !!r['remembered?'],
      rereview: !!r['rereview?'],
      duration: r.duration ?? undefined
    }))

export function parseMochi(bytes: Uint8Array): MochiFile {
  const files = unzipSync(bytes)
  if (!files['data.json']) {
    throw new Error(
      files['data.edn']
        ? 'This file uses the older data.edn format. Export it again from a current version of Mochi.'
        : 'This is not a .mochi file: data.json is missing.'
    )
  }
  const root: Raw = plain(transit.reader('json', { handlers: { dt: date, t: date } }).read(strFromU8(files['data.json'])))
  if (root?.version !== 2) throw new Error(`Unsupported .mochi version: ${root?.version}`)

  // Media is stored under a content hash so equal names from different decks cannot clash.
  const media = new Map<string, Uint8Array>()
  const renamed = new Map<string, string>()
  for (const [name, body] of Object.entries(files)) {
    if (name === 'data.json' || name.endsWith('/')) continue
    const stored = createHash('sha256').update(body).digest('hex').slice(0, 32) + extname(name).toLowerCase()
    media.set(stored, body)
    renamed.set(name, stored)
  }
  const relink = (text: unknown) =>
    String(text ?? '').replace(/(\]\(\s*)(?:@media\/)?([^)#]+?)(\s*(?:#[^)]*)?\))/g, (all, open, name, close) => {
      const stored = renamed.get(name)
      return stored ? `${open}@media/${stored}${close}` : all
    })

  const now = Date.now()
  const templates = list(root.templates).map(
    (t): Template => ({
      id: String(t.id),
      name: String(t.name ?? 'Untitled template'),
      content: relink(t.content),
      fields: Object.values<Raw>(t.fields ?? {})
        .sort(byPos)
        .map((f) => ({
          id: String(f.id),
          name: String(f.name ?? f.id),
          type: String(f.type ?? 'text'),
          multiline: !!f.options?.['multi-line?']
        }))
    })
  )

  const decks: Deck[] = []
  const rawCards: Raw[] = []
  for (const d of list(root.decks)) {
    const id = String(d.id ?? randomUUID())
    decks.push({
      id,
      name: String(d.name ?? 'Untitled deck'),
      parentId: d['parent-id'] ?? undefined,
      templateId: d['template-id'] ?? undefined,
      sort: Number(d.sort ?? decks.length),
      archived: !!d['archived?'],
      trashed: !!d['trashed?']
    })
    for (const c of list(d.cards)) rawCards.push({ ...c, 'deck-id': id })
  }
  rawCards.push(...list(root.cards))

  const known = new Set(decks.map((d) => d.id))
  let loose: Deck | undefined
  const cards = rawCards.map((c): Card => {
    let deckId = c['deck-id']
    if (!known.has(deckId)) {
      if (!loose) decks.push((loose = { id: randomUUID(), name: 'Imported cards', sort: decks.length }))
      deckId = loose.id
    }
    const created = time(c['created-at'], now)
    const tracked = { '': reviews(c.reviews), reverse: reviews(c['reverse-reviews']) } as Card['reviews']
    for (const [track, r] of Object.entries(c['cloze/reviews'] ?? {})) tracked[track] = reviews(r)
    return {
      id: String(c.id ?? randomUUID()),
      deckId,
      templateId: c['template-id'] ?? undefined,
      content: relink(c.content),
      fields: Object.fromEntries(
        Object.entries<Raw>(c.fields ?? {}).flatMap(([id, f]) => {
          const v = f !== null && typeof f === 'object' ? f.value : f
          return v === null || v === undefined ? [] : [[id, typeof v === 'string' ? relink(v) : v]]
        })
      ),
      pos: c.pos ?? undefined,
      archived: !!c['archived?'],
      trashed: !!c['trashed?'],
      createdAt: created,
      updatedAt: time(c['updated-at'], created),
      reviews: Object.fromEntries(Object.entries(tracked).filter(([, r]) => r.length)),
      missed: {
        '': !!c['needs-rereview?'],
        reverse: !!c['reverse/needs-rereview?'],
        ...(c['cloze/needs-rereview?'] ?? {})
      }
    }
  })
  return { decks, cards, templates, media }
}
