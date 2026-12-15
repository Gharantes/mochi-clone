import { useCallback, useEffect, useMemo, useState } from 'react'
import { deckPath, queues, search } from '../core/card.ts'
import { toDay } from '../core/schedule.ts'
import type { Db, Deck } from '../core/types.ts'
import { CardModal } from './CardModal.tsx'
import { CardList, DeckActions, DeckPage } from './DeckPage.tsx'
import { StoreContext, useStore, type CardTarget, type Page, type Store } from './store.ts'
import { Study } from './Study.tsx'
import { TemplatesPage } from './TemplatesPage.tsx'
import { TrashPage } from './TrashPage.tsx'
import { ContextMenu, Icon, type IconName, type Point } from './ui.tsx'

const reason = (e: unknown) => (e instanceof Error ? e.message.replace(/^Error invoking.*?Error: /, '') : e)
const fail = (e: unknown) => alert(`Could not save or load your data.\n\n${e instanceof Error ? e.message : e}`)

export function App() {
  const [db, setDb] = useState<Db>()
  const [page, setPage] = useState<Page>({ name: 'home' })
  const [modal, setModal] = useState<CardTarget>()
  const [query, setQuery] = useState('')
  const [day, setDay] = useState(() => toDay(new Date()))

  const reload = () => window.api.load().then(setDb, fail)
  useEffect(() => {
    reload()
    const timer = setInterval(() => setDay(toDay(new Date())), 30_000)
    return () => clearInterval(timer)
  }, [])

  const go = useCallback((next: Page) => {
    setQuery('')
    setModal(undefined)
    setPage(next)
  }, [])
  const save = useCallback<Store['save']>((kind, doc) => {
    setDb((old) => old && { ...old, [kind]: { ...old[kind], [doc.id]: doc } })
    window.api.put(kind, doc).catch(fail)
  }, [])
  const remove = useCallback<Store['remove']>((refs) => {
    setDb((old) => {
      if (!old) return old
      const next = { deck: { ...old.deck }, card: { ...old.card }, template: { ...old.template } }
      for (const { kind, id } of refs) delete next[kind][id]
      return next
    })
    window.api.remove(refs).catch(fail)
  }, [])
  const store = useMemo(() => db && { db, day, go, open: setModal, save, remove }, [db, day, go, save, remove])
  if (!store) return null

  const runImport = async () => {
    try {
      const message = await window.api.import()
      if (!message) return
      setPage({ name: 'home' })
      await reload()
      alert(message)
    } catch (e) {
      alert(`Import failed.\n\n${reason(e)}`)
    }
  }

  const runExport = async () => {
    try {
      const message = await window.api.export()
      if (message) alert(message)
    } catch (e) {
      alert(`Export failed.\n\n${reason(e)}`)
    }
  }

  return (
    <StoreContext value={store}>
      <Sidebar page={page} query={query} setQuery={setQuery} runImport={runImport} runExport={runExport} />
      <main>{query.trim() ? <Results query={query} /> : <Current page={page} />}</main>
      {modal && <CardModal key={modal.id ?? 'new'} target={modal} close={() => setModal(undefined)} />}
    </StoreContext>
  )
}

function Current({ page }: { page: Page }) {
  switch (page.name) {
    case 'deck': return <DeckPage key={page.id} id={page.id} />
    case 'study': return <Study key={`${page.mode} ${page.deckId}`} mode={page.mode} deckId={page.deckId} />
    case 'templates': return <TemplatesPage id={page.id} />
    case 'trash': return <TrashPage />
    case 'home': return <p className="empty">Choose a deck, create one, or import a .mochi file.</p>
  }
}

function Results({ query }: { query: string }) {
  const { db, day } = useStore()
  const cards = useMemo(() => search(db, query), [db, query])
  return (
    <section>
      <h1>{cards.length} {cards.length === 1 ? 'card' : 'cards'} found</h1>
      <CardList key={query} cards={cards} day={day} showDeck />
    </section>
  )
}

type SidebarProps = { page: Page; query: string; setQuery: (q: string) => void; runImport: () => void; runExport: () => void }

function Sidebar({ page, query, setQuery, runImport, runExport }: SidebarProps) {
  const { db, day, go, save } = useStore()
  const [menu, setMenu] = useState<Point & { id: string }>()
  const counts = useMemo(() => queues(db, day), [db, day])
  const dueByDeck = useMemo(() => {
    const out: Record<string, number> = {}
    for (const { card } of [...counts.due, ...counts.missed])
      for (const deck of deckPath(card.deckId, db.deck)) out[deck.id] = (out[deck.id] ?? 0) + 1
    return out
  }, [counts, db])

  const decks = Object.values(db.deck).filter((d) => deckPath(d.id, db.deck).every((p) => !p.trashed))
  const children = (parentId?: string) =>
    decks
      .filter((d) => (db.deck[d.parentId ?? ''] ? d.parentId : undefined) === parentId)
      .sort((a, b) => a.sort - b.sort || a.name.localeCompare(b.name))

  const addDeck = () => {
    const deck: Deck = { id: crypto.randomUUID(), name: '', sort: decks.length }
    save('deck', deck)
    go({ name: 'deck', id: deck.id })
  }
  // Leaves the page only when it shows the trashed deck or one of its subdecks.
  const leaveDeck = (id: string) => {
    const shown = page.name === 'deck' ? page.id : page.name === 'study' ? page.deckId : undefined
    if (deckPath(shown, db.deck).some((d) => d.id === id)) go({ name: 'home' })
  }
  const item = (label: string, icon: IconName, target: Page, count?: number) => (
    <button className="nav" aria-current={!query && page.name === target.name && !('deckId' in page && page.deckId) &&
      (!('mode' in target) || ('mode' in page && page.mode === target.mode))} onClick={() => go(target)}>
      <Icon name={icon} />
      <span>{label}</span>
      {!!count && <b className="count">{count}</b>}
    </button>
  )
  const tree = (parentId?: string) => {
    const list = children(parentId)
    return !!list.length && (
      <ul>
        {list.map((d) => (
          <li key={d.id}>
            <button className={`nav ${d.archived ? 'dim' : ''}`} aria-current={!query && page.name === 'deck' && page.id === d.id}
              onClick={() => go({ name: 'deck', id: d.id })}
              onAuxClick={(e) => e.button === 2 && setMenu({ id: d.id, x: e.clientX, y: e.clientY })}>
              <Icon name={d.archived ? 'archive' : 'deck'} />
              <span>{d.name || 'Untitled deck'}</span>
              {!!dueByDeck[d.id] && <b className="count">{dueByDeck[d.id]}</b>}
            </button>
            {tree(d.id)}
          </li>
        ))}
      </ul>
    )
  }

  return (
    <aside>
      <label className="search">
        <Icon name="search" />
        <input type="search" placeholder="Search" aria-label="Search cards" value={query} onChange={(e) => setQuery(e.target.value)} />
      </label>
      {item('Review', 'review', { name: 'study', mode: 'due' }, counts.due.length + counts.missed.length)}
      {item('New cards', 'fresh', { name: 'study', mode: 'fresh' }, counts.fresh.length)}
      <h2>Decks</h2>
      <nav>
        {tree()}
        <button className="nav dim" onClick={addDeck}><Icon name="plus" /><span>New Deck</span></button>
      </nav>
      {menu && db.deck[menu.id] && (
        <ContextMenu at={menu}><DeckActions deck={db.deck[menu.id]} onTrash={() => leaveDeck(menu.id)} /></ContextMenu>
      )}
      <footer>
        {item('Templates', 'template', { name: 'templates' })}
        <button className="nav" onClick={runImport}><Icon name="import" /><span>Import</span></button>
        <button className="nav" onClick={runExport}><Icon name="export" /><span>Export</span></button>
        {item('Trash', 'trash', { name: 'trash' })}
        <UpdateButton />
      </footer>
    </aside>
  )
}

function UpdateButton() {
  const [status, setStatus] = useState('')
  useEffect(() => window.api.onUpdateProgress((percent) => setStatus(`Downloading ${percent}%`)), [])
  const update = async () => {
    setStatus('Checking…')
    try {
      const message = await window.api.update()
      if (message) alert(message)
    } catch (e) {
      alert(`Update failed.\n\n${reason(e)}`)
    }
    setStatus('')
  }
  return <button className="nav" disabled={!!status} onClick={update}><Icon name="update" /><span>{status || 'Check for updates'}</span></button>
}
