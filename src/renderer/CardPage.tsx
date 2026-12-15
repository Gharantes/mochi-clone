import { useRef, useState } from 'react'
import { cardText, deckPath, sides } from '../core/card.ts'
import type { Card, Field, FieldValue } from '../core/types.ts'
import { Markdown } from './Markdown.tsx'
import { useDraft, useStore } from './store.ts'

type Props = { id?: string; deckId: string; templateId?: string }

export function CardPage({ id, deckId, templateId }: Props) {
  const { db } = useStore()
  const [fresh, setFresh] = useState(() => blank(deckId, templateId && db.template[templateId] ? templateId : undefined))
  const card = id ? db.card[id] : fresh
  if (!card) return <p className="empty">This card no longer exists.</p>
  return <Editor key={card.id} initial={card} another={(c) => setFresh(blank(c.deckId, c.templateId))} />
}

const blank = (deckId: string, templateId?: string): Card => ({
  id: crypto.randomUUID(), deckId, templateId, content: '', fields: {}, createdAt: Date.now(), updatedAt: Date.now(), reviews: {}, missed: {}
})

const isEmpty = (card: Card) => !card.content.trim() && Object.values(card.fields).every((v) => v === '' || v === false)

function Editor({ initial, another }: { initial: Card; another: (card: Card) => void }) {
  const { db, go, save } = useStore()
  const [card, update] = useDraft(initial, (c) => {
    if (db.card[c.id] || !isEmpty(c)) save('card', { ...c, updatedAt: Date.now() })
  })
  const template = card.templateId ? db.template[card.templateId] : undefined
  const decks = Object.values(db.deck).filter((d) => deckPath(d.id, db.deck).every((p) => !p.trashed))
  const label = (id: string) => deckPath(id, db.deck).map((d) => d.name || 'Untitled deck').reverse().join(' / ')

  const setTemplate = (templateId?: string) => {
    const keep = templateId && card.content.trim() && !card.fields.name
    update({ templateId, fields: keep ? { ...card.fields, name: card.content } : card.fields })
  }
  const trash = () => {
    update({ trashed: true })
    go({ name: 'deck', id: card.deckId })
  }
  return (
    <section onKeyDown={(e) => {
      if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) another(card)
      if (e.key === 'Escape') go({ name: 'deck', id: card.deckId })
    }}>
      <div className="bar">
        <button onClick={() => go({ name: 'deck', id: card.deckId })}>← {db.deck[card.deckId]?.name || 'Deck'}</button>
        <label>
          Deck{' '}
          <select value={card.deckId} onChange={(e) => update({ deckId: e.target.value })}>
            {decks.map((d) => <option key={d.id} value={d.id}>{label(d.id)}</option>)}
          </select>
        </label>
        <label>
          Template{' '}
          <select value={card.templateId ?? ''} onChange={(e) => setTemplate(e.target.value || undefined)}>
            <option value="">None</option>
            {Object.values(db.template).map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
          </select>
        </label>
        <span className="space" />
        <button onClick={() => update({ archived: !card.archived })}>{card.archived ? 'Unarchive' : 'Archive'}</button>
        <button onClick={trash}>Move to trash</button>
        <button className="primary" title="Ctrl+Enter" onClick={() => another(card)}>Add another</button>
      </div>
      <div className="split">
        <div className="fields">
          {template ? (
            template.fields.map((f, i) => (
              <FieldInput key={f.id} field={f} value={card.fields[f.id]} autoFocus={i === 0}
                onChange={(v) => update({ fields: { ...card.fields, [f.id]: v } })} />
            ))
          ) : (
            <TextEditor value={card.content} onChange={(content) => update({ content })} />
          )}
          <p className="hint">Changes are saved automatically.</p>
        </div>
        <div className="card">
          {sides(cardText(card, db.template)).map((side, i) => <Markdown key={i} text={side} />)}
        </div>
      </div>
    </section>
  )
}

type FieldProps = { field: Field; value?: FieldValue; autoFocus: boolean; onChange: (v: FieldValue) => void }

function FieldInput({ field, value, autoFocus, onChange }: FieldProps) {
  if (field.type === 'boolean')
    return <label className="check"><input type="checkbox" checked={!!value} onChange={(e) => onChange(e.target.checked)} /> {field.name}</label>
  const props = {
    value: String(value ?? ''),
    autoFocus,
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => onChange(e.target.value)
  }
  return (
    <label>
      {field.name}
      {field.multiline ? <textarea rows={5} {...props} /> : <input type={field.type === 'number' ? 'number' : 'text'} step="any" {...props} />}
    </label>
  )
}

export function TextEditor({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const ref = useRef<HTMLTextAreaElement>(null)
  // execCommand keeps the browser's own undo history.
  const insert = (before: string, after = '') => {
    const el = ref.current!
    const selected = el.value.slice(el.selectionStart, el.selectionEnd)
    el.focus()
    document.execCommand('insertText', false, before + selected + after)
    if (after) el.setSelectionRange(el.selectionEnd - after.length, el.selectionEnd - after.length)
  }
  const actions: [string, string, () => void][] = [
    ['Bold', 'b', () => insert('**', '**')],
    ['Italic', 'i', () => insert('*', '*')],
    ['Hide text', 'l', () => insert('{{', '}}')],
    ['New side', 'd', () => insert('\n---\n')]
  ]
  return (
    <>
      <div className="bar">
        {actions.map(([label, key, run]) => (
          <button key={key} title={`Ctrl+${key.toUpperCase()}`} onMouseDown={(e) => e.preventDefault()} onClick={run}>{label}</button>
        ))}
      </div>
      <textarea ref={ref} className="content" aria-label="Card content" autoFocus value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => {
          const action = (e.ctrlKey || e.metaKey) && actions.find(([, key]) => key === e.key.toLowerCase())
          if (!action) return
          e.preventDefault()
          action[2]()
        }} />
    </>
  )
}
