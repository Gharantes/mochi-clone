import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { byPosition, cardName, cardText, deckPath, queues, sides, tracks } from '../core/card.ts'
import type { Card, Day, Db, Deck } from '../core/types.ts'
import { CardContextMenu, TemplatePicker } from './CardModal.tsx'
import { Markdown } from './Markdown.tsx'
import { useStore } from './store.ts'
import { newTemplate } from './TemplatesPage.tsx'
import { Icon, Menu, type Point } from './ui.tsx'

export function DeckPage({ id }: { id: string }) {
  const { db, day, go, open, save } = useStore()
  const deck = db.deck[id]
  const [name, setName] = useState(deck?.name ?? '')
  const counts = useMemo(() => queues(db, day, id), [db, day, id])
  const cards = useMemo(
    () => Object.values(db.card).filter((c) => c.deckId === id && !c.trashed).sort(byPosition),
    [db, id]
  )
  const templateId = deck?.templateId
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'n' || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return
      if ((e.target as HTMLElement).closest('input, textarea, select') || document.querySelector('dialog[open]')) return
      e.preventDefault()
      open({ deckId: id, templateId })
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [id, templateId, open])
  if (!deck) return <p className="empty">This deck no longer exists.</p>

  const due = counts.due.length + counts.missed.length
  const newCard = () => open({ deckId: id, templateId })
  const addTemplate = () => {
    const template = newTemplate()
    save('template', template)
    go({ name: 'templates', id: template.id })
  }
  return (
    <section>
      <header className="top">
        <Icon name="deck" />
        {deckPath(deck.parentId, db.deck).reverse().map((d) => (
          <span key={d.id} className="path"><button className="ghost" onClick={() => go({ name: 'deck', id: d.id })}>{d.name || 'Untitled deck'}</button>/</span>
        ))}
        <input className="title" aria-label="Deck name" placeholder="Deck name" value={name} autoFocus={!deck.name}
          onChange={(e) => {
            setName(e.target.value)
            save('deck', { ...deck, name: e.target.value })
          }} />
        <TemplatePicker value={deck.templateId} onChange={(templateId) => save('deck', { ...deck, templateId })} />
        <span className="space" />
        {!!counts.fresh.length && (
          <button onClick={() => go({ name: 'study', mode: 'fresh', deckId: id })}><Icon name="fresh" /> New cards <b className="count">{counts.fresh.length}</b></button>
        )}
        {!!due && (
          <button className="primary" onClick={() => go({ name: 'study', mode: 'due', deckId: id })}><Icon name="review" /> Review <b className="count">{due}</b></button>
        )}
        <Menu label="Deck options" icon="dots" className="ghost">
          <DeckActions deck={deck} onTrash={() => go({ name: 'home' })} />
        </Menu>
      </header>
      <div className="tabs">
        <h2>Cards</h2>
        <div className="joined">
          <button onClick={newCard}><Icon name="plus" /> New Card <kbd>N</kbd></button>
          <Menu label="New card with another template" icon="down">
            {Object.values(db.template).map((t) => (
              <button key={t.id} onClick={() => open({ deckId: id, templateId: t.id })}><Icon name="template" /><span>{t.name || 'Untitled template'}</span></button>
            ))}
            <button onClick={() => open({ deckId: id })}><Icon name="none" /><span>No template</span></button>
            <hr />
            <button onClick={addTemplate}><Icon name="plus" /><span>New template</span></button>
          </Menu>
        </div>
      </div>
      {deck.archived && <p className="note">This deck is archived, so its cards are not reviewed.</p>}
      <CardList cards={cards} day={day}>
        <li className="add"><button onClick={newCard}><Icon name="plus" /> New Card <kbd>N</kbd></button></li>
      </CardList>
    </section>
  )
}

/** The items of a deck's options menu. */
export function DeckActions({ deck, onTrash }: { deck: Deck; onTrash: () => void }) {
  const { db, go, save } = useStore()
  const addSubdeck = () => {
    const child = { id: crypto.randomUUID(), name: '', parentId: deck.id, sort: Object.keys(db.deck).length }
    save('deck', child)
    go({ name: 'deck', id: child.id })
  }
  return (
    <>
      <button onClick={addSubdeck}><Icon name="plus" /><span>New subdeck</span></button>
      <button onClick={() => save('deck', { ...deck, archived: !deck.archived })}><Icon name="archive" /><span>{deck.archived ? 'Unarchive' : 'Archive'}</span></button>
      <button onClick={() => {
        save('deck', { ...deck, trashed: true })
        onTrash()
      }}><Icon name="trash" /><span>Move to Trash</span></button>
    </>
  )
}

export function cardStatus(card: Card, templates: Db['template'], day: Day) {
  if (card.archived) return 'Archived'
  const all = tracks(cardText(card, templates))
  const dates = all.flatMap((t) => card.reviews[t]?.at(-1)?.due ?? [])
  if (all.some((t) => card.missed[t] && card.reviews[t]?.length)) return 'Missed'
  if (dates.length < all.length) return 'New'
  const next = dates.sort()[0]
  return next <= day ? 'Due' : `Due ${new Date(`${next}T00:00`).toLocaleDateString()}`
}

const PAGE = 200

/** A grid of cards showing their first side. `children` come before the cards. */
export function CardList({ cards, day, showDeck, children }: { cards: Card[]; day: Day; showDeck?: boolean; children?: ReactNode }) {
  const { db, open } = useStore()
  const [limit, setLimit] = useState(PAGE)
  const [menu, setMenu] = useState<Point & { id: string }>()
  if (!cards.length && !children) return <p className="empty">No cards here.</p>
  return (
    <>
      <ul className="cards">
        {children}
        {cards.slice(0, limit).map((card) => {
          const [front, ...hidden] = sides(cardText(card, db.template))
          const status = cardStatus(card, db.template, day)
          return (
            <li key={card.id} className={card.archived ? 'tile dim' : 'tile'}
              onAuxClick={(e) => e.button === 2 && setMenu({ id: card.id, x: e.clientX, y: e.clientY })}>
              <div className="front" inert><Markdown text={front} /></div>
              {!!hidden.length && <small className="hidden-sides">+ {hidden.length} hidden {hidden.length === 1 ? 'side' : 'sides'}</small>}
              <small className={`status ${status === 'New' ? 'new' : ''}`}>{status}{showDeck && ` · ${db.deck[card.deckId]?.name || 'Untitled deck'}`}</small>
              <button className="cover" aria-label={cardName(card, db.template)} onClick={() => open({ id: card.id, deckId: card.deckId })} />
            </li>
          )
        })}
      </ul>
      {menu && db.card[menu.id] && <CardContextMenu card={db.card[menu.id]} at={menu} />}
      {cards.length > limit && <button onClick={() => setLimit(limit + PAGE)}>Show more ({cards.length - limit} left)</button>}
    </>
  )
}
