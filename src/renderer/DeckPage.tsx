import { useMemo, useState } from 'react'
import { byPosition, cardName, cardText, deckPath, queues, tracks } from '../core/card.ts'
import type { Card, Day } from '../core/types.ts'
import { useStore } from './store.ts'

export function DeckPage({ id }: { id: string }) {
  const { db, day, go, save } = useStore()
  const deck = db.deck[id]
  const [name, setName] = useState(deck?.name ?? '')
  const counts = useMemo(() => queues(db, day, id), [db, day, id])
  const cards = useMemo(
    () => Object.values(db.card).filter((c) => c.deckId === id && !c.trashed).sort(byPosition),
    [db, id]
  )
  if (!deck) return <p className="empty">This deck no longer exists.</p>

  const due = counts.due.length + counts.missed.length
  const addSubdeck = () => {
    const child = { id: crypto.randomUUID(), name: '', parentId: id, sort: Object.keys(db.deck).length }
    save('deck', child)
    go({ name: 'deck', id: child.id })
  }
  const trash = () => {
    save('deck', { ...deck, trashed: true })
    go({ name: 'home' })
  }
  return (
    <section>
      <p className="path">{deckPath(deck.parentId, db.deck).map((d) => d.name || 'Untitled deck').reverse().join(' / ')}</p>
      <input className="title" aria-label="Deck name" placeholder="Deck name" value={name} autoFocus={!deck.name}
        onChange={(e) => {
          setName(e.target.value)
          save('deck', { ...deck, name: e.target.value })
        }} />
      <div className="bar">
        <button className="primary" onClick={() => go({ name: 'card', deckId: id, templateId: deck.templateId })}>New card</button>
        <button disabled={!due} onClick={() => go({ name: 'study', mode: 'due', deckId: id })}>Review {due}</button>
        <button disabled={!counts.fresh.length} onClick={() => go({ name: 'study', mode: 'fresh', deckId: id })}>
          Learn {counts.fresh.length} new
        </button>
        <span className="space" />
        <label>
          Template{' '}
          <select value={deck.templateId ?? ''} onChange={(e) => save('deck', { ...deck, templateId: e.target.value || undefined })}>
            <option value="">None</option>
            {Object.values(db.template).map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
          </select>
        </label>
        <button onClick={addSubdeck}>New subdeck</button>
        <button onClick={() => save('deck', { ...deck, archived: !deck.archived })}>{deck.archived ? 'Unarchive' : 'Archive'}</button>
        <button onClick={trash}>Move to trash</button>
      </div>
      {deck.archived && <p className="note">This deck is archived, so its cards are not reviewed.</p>}
      <CardList cards={cards} day={day} />
    </section>
  )
}

const PAGE = 200

export function CardList({ cards, day, showDeck }: { cards: Card[]; day: Day; showDeck?: boolean }) {
  const { db, go } = useStore()
  const [limit, setLimit] = useState(PAGE)
  if (!cards.length) return <p className="empty">No cards here.</p>

  const status = (card: Card) => {
    if (card.archived) return 'Archived'
    const all = tracks(cardText(card, db.template))
    const dates = all.flatMap((t) => card.reviews[t]?.at(-1)?.due ?? [])
    if (all.some((t) => card.missed[t] && card.reviews[t]?.length)) return 'Missed'
    if (dates.length < all.length) return 'New'
    const next = dates.sort()[0]
    return next <= day ? 'Due' : `Due ${new Date(`${next}T00:00`).toLocaleDateString()}`
  }
  return (
    <>
      <ul className="cards">
        {cards.slice(0, limit).map((card) => (
          <li key={card.id}>
            <button onClick={() => go({ name: 'card', id: card.id, deckId: card.deckId })}>
              <span>{cardName(card, db.template)}</span>
              {showDeck && <small>{db.deck[card.deckId]?.name}</small>}
              <small>{status(card)}</small>
            </button>
          </li>
        ))}
      </ul>
      {cards.length > limit && <button onClick={() => setLimit(limit + PAGE)}>Show more ({cards.length - limit} left)</button>}
    </>
  )
}
