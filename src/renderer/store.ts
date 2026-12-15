import { createContext, useContext, useEffect, useRef, useState } from 'react'
import type { Day, Db, Kind, Kinds, Ref } from '../core/types.ts'
import type { Api } from '../preload/index.ts'

declare global {
  interface Window {
    api: Api
  }
}

export type Page =
  | { name: 'deck'; id: string }
  | { name: 'study'; mode: 'fresh' | 'due'; deckId?: string }
  | { name: 'templates'; id?: string }
  | { name: 'trash' }
  | { name: 'home' }

/** A card to show; without an id, a new card. */
export type CardTarget = { id?: string; deckId: string; templateId?: string; edit?: boolean }

export type Store = {
  db: Db
  day: Day
  go: (page: Page) => void
  open: (card: CardTarget) => void
  save: <K extends Kind>(kind: K, doc: Kinds[K]) => void
  remove: (refs: Ref[]) => void
}

export const StoreContext = createContext<Store>(null!)
export const useStore = () => useContext(StoreContext)

/** Local draft of a document, saved shortly after each change and on leaving the page. */
export function useDraft<T>(initial: T, save: (value: T) => void): [T, (patch: Partial<T>) => void] {
  const [draft, setDraft] = useState(initial)
  const pending = useRef<T | null>(null)
  const latest = useRef({ draft, save })
  latest.current.save = save
  const flush = () => {
    if (pending.current) latest.current.save(pending.current)
    pending.current = null
  }
  useEffect(() => {
    const timer = setTimeout(flush, 400)
    return () => clearTimeout(timer)
  }, [draft])
  useEffect(() => {
    window.addEventListener('blur', flush)
    window.addEventListener('beforeunload', flush)
    return () => {
      window.removeEventListener('blur', flush)
      window.removeEventListener('beforeunload', flush)
      flush()
    }
  }, [])
  const update = (patch: Partial<T>) => {
    latest.current.draft = pending.current = { ...latest.current.draft, ...patch }
    setDraft(latest.current.draft)
  }
  return [draft, update]
}
