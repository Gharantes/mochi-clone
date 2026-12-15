import { useEffect, useMemo, useRef, useState } from 'react'
import { cardText, hasHidden, queues, sides, type Item } from '../core/card.ts'
import { forget, learn, remember } from '../core/schedule.ts'
import type { Card } from '../core/types.ts'
import { Markdown } from './Markdown.tsx'
import { useStore } from './store.ts'

const keyOf = (item: Item) => `${item.card.id} ${item.track}`

export function Study({ mode, deckId }: { mode: 'fresh' | 'due'; deckId?: string }) {
  const { db, day, go, save } = useStore()
  const queue = useMemo(() => queues(db, day, deckId), [db, day, deckId])
  // Cards answered or skipped in this session go to the back of the queue.
  const seen = useRef(new Map<string, number>())
  const [turn, setTurn] = useState(0)
  const missedRound = mode === 'due' && !queue.due.length
  const items = mode === 'fresh' ? queue.fresh.filter((i) => !seen.current.has(keyOf(i))) : missedRound ? queue.missed : queue.due
  const order = (i: Item) => seen.current.get(keyOf(i)) ?? -1
  const item = missedRound ? [...items].sort((a, b) => order(a) - order(b))[0] : items[0]

  const answer = (change?: (card: Card, track: string, day: string) => Card) => {
    if (!item) return
    if (change) save('card', change(item.card, item.track, day))
    seen.current.set(keyOf(item), turn)
    setTurn(turn + 1)
  }
  const back = () => go(deckId ? { name: 'deck', id: deckId } : { name: 'home' })

  if (!item) {
    const due = queue.due.length + queue.missed.length
    return (
      <section className="done">
        <h1>{mode === 'fresh' ? 'No more new cards' : 'All reviewed for today'}</h1>
        {mode === 'fresh' && due > 0 && <button className="primary" autoFocus onClick={() => go({ name: 'study', mode: 'due', deckId })}>Review {due} cards</button>}
        {mode === 'due' && queue.fresh.length > 0 && <button onClick={() => go({ name: 'study', mode: 'fresh', deckId })}>Learn {queue.fresh.length} new cards</button>}
        <button onClick={back}>Back</button>
      </section>
    )
  }
  return (
    <section className="study">
      <div className="bar">
        <button onClick={back}>Stop</button>
        <span className="path">{db.deck[item.card.deckId]?.name}</span>
        <span className="space" />
        <span>{mode === 'fresh' ? 'New' : missedRound ? 'Missed' : 'Review'}: {items.length} left</span>
        <button onClick={() => go({ name: 'card', id: item.card.id, deckId: item.card.deckId })}>Edit</button>
      </div>
      <Flashcard key={`${keyOf(item)} ${turn}`} text={cardText(item.card, db.template)} track={item.track} isNew={mode === 'fresh'} answer={answer} />
    </section>
  )
}

type FlashcardProps = { text: string; track: string; isNew: boolean; answer: (change?: typeof learn) => void }

function Flashcard({ text, track, isNew, answer }: FlashcardProps) {
  const all = sides(text)
  const [shown, setShown] = useState(1)
  const [revealed, setRevealed] = useState(false)
  const hidden = !revealed && all.slice(0, shown).some((s) => hasHidden(s, track))
  const finished = !hidden && shown === all.length

  const next = () => (hidden ? setRevealed(true) : setShown((n) => Math.min(n + 1, all.length)))
  const run = (key: string) => {
    if (key === ' ' && !finished) next()
    else if (finished && isNew && (key === ' ' || key === '2')) answer(learn)
    else if (finished && !isNew && key === '1') answer(forget)
    else if (finished && !isNew && key === '2') answer(remember)
    else return false
    return true
  }
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return
      if ((e.target as HTMLElement).closest('input, textarea, select, audio, video')) return
      if (e.key === ' ' && (e.target as HTMLElement).closest('button')) return
      if (run(e.key)) e.preventDefault()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })
  return (
    <>
      <div className="card" aria-live="polite">
        {all.slice(0, shown).map((side, i) => <Markdown key={i} text={side} track={track} revealed={revealed} />)}
      </div>
      <div className="answers">
        {!finished && <button className="primary" onClick={next}>{hidden ? 'Show hidden text' : 'Show next side'} <kbd>Space</kbd></button>}
        {finished && !isNew && (
          <>
            <button className="forgot" onClick={() => answer(forget)}>Forgot <kbd>1</kbd></button>
            <button className="remembered" onClick={() => answer(remember)}>Remembered <kbd>2</kbd></button>
          </>
        )}
        {finished && isNew && <button className="primary" onClick={() => answer(learn)}>Add to reviews <kbd>Space</kbd></button>}
        {isNew && <button onClick={() => answer()}>Skip for now</button>}
      </div>
    </>
  )
}
