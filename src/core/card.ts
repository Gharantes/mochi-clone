import type { Card, Day, Db, Deck, FieldValue, Template } from './types.ts'

const CLOZE = /\{\{(?:(\d+)::)?([\s\S]+?)\}\}/g

export const sides = (text: string) => text.split(/\r?\n---\r?\n/)

/** Fills `<<Field>>`, `<<#Field>>…<</Field>>` and `<<^Field>>…<</Field>>`. */
export function fillTemplate(template: Template, values: Record<string, FieldValue>): string {
  const byName = new Map(template.fields.map((f) => [f.name.trim(), values[f.id] ?? '']))
  const filled = (v?: FieldValue) => (typeof v === 'string' ? v.trim() !== '' : v !== undefined && v !== false)
  const sections = (text: string): string =>
    text.replace(/<<([#^])\s*([^>]+?)\s*>>([\s\S]*?)<<\/\s*\2\s*>>/g, (_, sign, name, body) =>
      filled(byName.get(name)) === (sign === '#') ? sections(body) : ''
    )
  return sections(template.content).replace(/<<\s*([^>#^/][^>]*?)\s*>>/g, (_, name) => String(byName.get(name) ?? ''))
}

export function cardText(card: Card, templates: Db['template']): string {
  const template = card.templateId && templates[card.templateId]
  return template ? fillTemplate(template, card.fields) : card.content
}

export function cardName(card: Card, templates: Db['template']): string {
  const source = card.templateId && templates[card.templateId] ? String(card.fields.name ?? '') : card.content
  const line = source.split('\n').find((l) => l.trim() && l.trim() !== '---') ?? ''
  const plain = line
    .replace(CLOZE, '$2')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
    .replace(/!?\[\[(?:([^\]|]*)\|)?([^\]]*)\]\]/g, (_, title, id) => title ?? id)
    .replace(/^[#>\s]+|[*`]/g, '')
    .trim()
  return plain || 'Untitled card'
}

/** The parts of a card reviewed separately: each cloze number, or the whole card (""). */
export function tracks(text: string): string[] {
  const numbers = new Set([...text.matchAll(CLOZE)].flatMap((m) => (m[1] ? [m[1]] : [])))
  return numbers.size ? [...numbers].sort((a, b) => Number(a) - Number(b)) : ['']
}

export const hasHidden = (text: string, track: string) => [...text.matchAll(CLOZE)].some((m) => (m[1] ?? '') === track)

/** The deck followed by its parents. */
export function deckPath(id: string | undefined, decks: Db['deck']): Deck[] {
  const path: Deck[] = []
  for (let deck = id ? decks[id] : undefined; deck && !path.includes(deck); deck = decks[deck.parentId ?? '']) path.push(deck)
  return path
}

export type Item = { card: Card; track: string }
export type Queues = { fresh: Item[]; due: Item[]; missed: Item[] }

export const byPosition = (a: Card, b: Card) => {
  const [x, y] = [a.pos ?? '', b.pos ?? '']
  return x < y ? -1 : x > y ? 1 : b.createdAt - a.createdAt
}

/** Review queues for one deck and its subdecks, or for everything. */
export function queues(db: Db, day: Day, deckId?: string): Queues {
  const out: Queues = { fresh: [], due: [], missed: [] }
  const active = new Set(
    Object.keys(db.deck).filter((id) => {
      const path = deckPath(id, db.deck)
      return path.every((d) => !d.archived && !d.trashed) && (!deckId || path.some((d) => d.id === deckId))
    })
  )
  for (const card of Object.values(db.card)) {
    if (card.archived || card.trashed || !active.has(card.deckId)) continue
    for (const track of tracks(cardText(card, db.template))) {
      const last = card.reviews[track]?.at(-1)
      if (!last) out.fresh.push({ card, track })
      else if (card.missed[track]) out.missed.push({ card, track })
      else if (last.due <= day) out.due.push({ card, track })
    }
  }
  out.fresh.sort((a, b) => byPosition(a.card, b.card))
  const due = (i: Item) => i.card.reviews[i.track].at(-1)!.due
  out.due.sort((a, b) => due(a).localeCompare(due(b)))
  return out
}

const fold = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()

/** Cards containing every word, ignoring case and accents. */
export function search(db: Db, query: string): Card[] {
  const words = fold(query).split(/\s+/).filter(Boolean)
  if (!words.length) return []
  return Object.values(db.card).filter((card) => {
    if (card.trashed || deckPath(card.deckId, db.deck).some((d) => d.trashed)) return false
    const text = fold(cardText(card, db.template))
    return words.every((w) => text.includes(w))
  })
}
