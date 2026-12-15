import { cardName, deckPath } from '../core/card.ts'
import type { Card, Deck, Ref } from '../core/types.ts'
import { useStore } from './store.ts'

export function TrashPage() {
  const { db, save, remove } = useStore()
  const decks = Object.values(db.deck).filter((d) => d.trashed)
  const cards = Object.values(db.card).filter((c) => c.trashed)

  /** A deck together with its subdecks and all their cards. */
  const contents = (deck: Deck): Ref[] => {
    const inside = (id: string) => deckPath(id, db.deck).includes(deck)
    return [
      ...Object.keys(db.deck).filter(inside).map((id): Ref => ({ kind: 'deck', id })),
      ...Object.values(db.card).filter((c) => inside(c.deckId)).map((c): Ref => ({ kind: 'card', id: c.id }))
    ]
  }
  const destroyDeck = (deck: Deck) => {
    const refs = contents(deck)
    const count = refs.filter((r) => r.kind === 'card').length
    if (confirm(`Delete "${deck.name}" and its ${count} cards forever? This cannot be undone.`)) remove(refs)
  }
  const destroyCard = (card: Card) => {
    if (confirm('Delete this card forever? This cannot be undone.')) remove([{ kind: 'card', id: card.id }])
  }
  if (!decks.length && !cards.length) return <p className="empty">The trash is empty.</p>
  return (
    <section>
      <h1>Trash</h1>
      <ul className="trash">
        {decks.map((d) => (
          <li key={d.id}>
            <span>{d.name || 'Untitled deck'} <small>deck</small></span>
            <button onClick={() => save('deck', { ...d, trashed: false })}>Restore</button>
            <button onClick={() => destroyDeck(d)}>Delete forever</button>
          </li>
        ))}
        {cards.map((c) => (
          <li key={c.id}>
            <span>{cardName(c, db.template)}</span>
            <button onClick={() => save('card', { ...c, trashed: false })}>Restore</button>
            <button onClick={() => destroyCard(c)}>Delete forever</button>
          </li>
        ))}
      </ul>
    </section>
  )
}
