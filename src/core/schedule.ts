import type { Card, Day, Review } from './types.ts'

const REMEMBER = 2
const FORGET = 0.5
const DAY_MS = 86_400_000

export function toDay(d: Date): Day {
  const pad = (n: number, size = 2) => String(n).padStart(size, '0')
  return `${pad(d.getFullYear(), 4)}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

export const addDays = (day: Day, n: number): Day => new Date(Date.parse(day) + n * DAY_MS).toISOString().slice(0, 10)

const daysBetween = (a: Day, b: Day) => Math.round((Date.parse(b) - Date.parse(a)) / DAY_MS)

function push(card: Card, track: string, review: Review, missed: boolean): Card {
  return {
    ...card,
    reviews: { ...card.reviews, [track]: [...(card.reviews[track] ?? []), review] },
    missed: { ...card.missed, [track]: missed }
  }
}

/** Puts a new card on the schedule, due the same day. */
export function learn(card: Card, track: string, day: Day): Card {
  if (card.reviews[track]?.length) return card
  return push(card, track, { date: day, due: day, remembered: true }, false)
}

export function remember(card: Card, track: string, day: Day): Card {
  const last = card.reviews[track]?.at(-1)
  if (last && day < last.due) return { ...card, missed: { ...card.missed, [track]: false } }
  const base = last ? Math.max(last.interval ?? 0, daysBetween(last.date, day)) : 0
  const interval = Math.max(1, base * REMEMBER)
  return push(card, track, { date: day, due: addDays(day, Math.round(interval)), interval, remembered: true }, false)
}

export function forget(card: Card, track: string, day: Day): Card {
  const last = card.reviews[track]?.at(-1)
  const missed = !!card.missed[track]
  if (last && day < last.due && !missed) return card
  // A second miss in the same day's missed round only keeps the flag.
  if (last && !last.remembered && last.rereview && last.date === day) {
    return { ...card, missed: { ...card.missed, [track]: true } }
  }
  const base = missed && last ? daysBetween(last.date, day) : (last?.interval ?? 1)
  const interval = Math.max(1, base * FORGET)
  const review = { date: day, due: addDays(day, Math.round(interval)), interval, remembered: false, rereview: missed }
  return push(card, track, review, true)
}
