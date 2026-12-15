import { useEffect, useRef, useState } from 'react'
import { cardText, deckPath, sides } from '../core/card.ts'
import type { Card, Field, FieldValue } from '../core/types.ts'
import { cardStatus } from './DeckPage.tsx'
import { Markdown } from './Markdown.tsx'
import { useStore, type CardTarget } from './store.ts'
import { ContextMenu, Icon, Menu, type Point } from './ui.tsx'

const SAVE_MODES = {
  save: ['Save', 'Save the card and show it.'],
  close: ['Save & Close', 'Save the card and go back to the deck.'],
  add: ['Save & Add', 'Save the card and start a new one.']
}
type SaveMode = keyof typeof SAVE_MODES

const blank = (deckId: string, templateId?: string): Card => ({
  id: crypto.randomUUID(), deckId, templateId, content: '', fields: {}, createdAt: Date.now(), updatedAt: Date.now(), reviews: {}, missed: {}
})

const isEmpty = (card: Card) => !card.content.trim() && Object.values(card.fields).every((v) => v === '' || v === false)

/** Shows a card, or edits a new or existing one. Edits are kept only when saved. */
export function CardModal({ target, close }: { target: CardTarget; close: () => void }) {
  const { db, day, save } = useStore()
  const dialog = useRef<HTMLDialogElement>(null)
  const [id, setId] = useState(target.id)
  const [base, setBase] = useState(() => {
    if (target.id) return target.edit ? db.card[target.id] : undefined
    return blank(target.deckId, target.templateId && db.template[target.templateId] ? target.templateId : undefined)
  })
  const [draft, setDraft] = useState(base)
  const [asking, setAsking] = useState(false)
  const [mode, setMode] = useState<SaveMode>(() => {
    const saved = localStorage.getItem('saveMode')
    return saved && saved in SAVE_MODES ? (saved as SaveMode) : 'save'
  })

  const isNew = !!draft && !db.card[draft.id]
  const empty = isNew && isEmpty(draft)
  const dirty = draft !== base && !empty
  const card = draft ?? (id ? db.card[id] : undefined)

  const edit = (next?: Card) => {
    setBase(next)
    setDraft(next)
    setAsking(false)
  }
  const stopEditing = () => (isNew || target.edit ? close() : edit())
  const leave = () => {
    if (asking) setAsking(false)
    else if (dirty) setAsking(true)
    else if (draft) stopEditing()
    else close()
  }
  const commit = () => {
    if (!draft || empty || asking) return
    save('card', { ...draft, updatedAt: Date.now() })
    if (!isNew) return stopEditing()
    if (mode === 'close') return close()
    setId(mode === 'add' ? undefined : draft.id)
    edit(mode === 'add' ? blank(draft.deckId, draft.templateId) : undefined)
  }

  useEffect(() => {
    dialog.current!.showModal()
    dialog.current!.querySelector<HTMLElement>('textarea, input')?.focus()
  }, [])
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.isComposing || document.querySelector(':popover-open')) return
      const typing = (e.target as HTMLElement).closest('input, textarea, select')
      if (e.key === 'Escape') leave()
      else if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) commit()
      else if (e.key === 'e' && !draft && card && !typing && !e.ctrlKey && !e.metaKey && !e.altKey) edit(card)
      else return
      e.preventDefault()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })
  // The main process asks before closing the window while this is set.
  useEffect(() => {
    if (!dirty) return
    const stop = (e: BeforeUnloadEvent) => e.preventDefault()
    window.addEventListener('beforeunload', stop)
    return () => window.removeEventListener('beforeunload', stop)
  }, [dirty])

  const template = card?.templateId ? db.template[card.templateId] : undefined
  const change = (patch: Partial<Card>) => card && setDraft({ ...card, ...patch })
  const saveNow = (patch: Partial<Card>) => card && save('card', { ...card, ...patch, updatedAt: Date.now() })

  const saveButton = (
    <div className="joined">
      <button disabled={empty} onClick={commit}>{isNew ? SAVE_MODES[mode][0] : 'Save'} <kbd>Ctrl</kbd><kbd>⏎</kbd></button>
      {isNew && (
        <Menu label="Save options" icon="down">
          {(Object.keys(SAVE_MODES) as SaveMode[]).map((m) => (
            <button key={m} aria-pressed={m === mode} onClick={() => {
              setMode(m)
              localStorage.setItem('saveMode', m)
            }}>
              <span>{SAVE_MODES[m][0]}<small>{SAVE_MODES[m][1]}</small></span>
              {m === mode && <Icon name="check" />}
            </button>
          ))}
        </Menu>
      )}
    </div>
  )

  return (
    <dialog ref={dialog} className="modal" aria-label={isNew ? 'New card' : 'Card'} onClose={close}
      onCancel={(e) => e.preventDefault()} onMouseDown={(e) => e.target === e.currentTarget && leave()}>
      {!card ? (
        <p className="empty">This card no longer exists.</p>
      ) : !draft ? (
        <>
          <CardMenu card={card} onEdit={() => edit(card)} onTrash={close} />
          <div className="sides">{sides(cardText(card, db.template)).map((side, i) => <Markdown key={i} text={side} />)}</div>
          <footer><Placement card={card} onChange={saveNow} /><span className="space" /><small className="status">{cardStatus(card, db.template, day)}</small></footer>
        </>
      ) : template ? (
        <>
          <header>
            <button className="ghost" onClick={leave}>Cancel <kbd>Esc</kbd></button>
            <span className="space" />
            {saveButton}
          </header>
          <div className="fields" key={draft.id}>
            {template.fields.map((f, i) => (
              <FieldInput key={f.id} field={f} value={draft.fields[f.id]} autoFocus={i === 0}
                onChange={(v) => change({ fields: { ...draft.fields, [f.id]: v } })} />
            ))}
          </div>
          <footer><Placement card={draft} onChange={change} /></footer>
        </>
      ) : (
        <>
          <div className="corner"><button className="ghost" aria-label="Close" title="Close (Esc)" onClick={leave}><Icon name="close" /></button></div>
          <TextEditor key={draft.id} value={draft.content} onChange={(content) => change({ content })}>{saveButton}</TextEditor>
        </>
      )}
      {asking && (
        <div className="ask" role="alertdialog" aria-label="Discard changes?">
          <div>
            <h2>Discard changes?</h2>
            <p>You have unsaved changes.</p>
            <button className="danger" onClick={stopEditing}>Close and discard</button>
            <button autoFocus onClick={() => setAsking(false)}>Keep editing</button>
          </div>
        </div>
      )}
    </dialog>
  )
}

type CardActionsProps = { card: Card; onEdit: () => void; onTrash?: () => void }

/** The options button in the corner of a card. */
export const CardMenu = (props: CardActionsProps) => (
  <div className="corner"><Menu label="Card options" icon="dots" className="ghost"><CardActions {...props} /></Menu></div>
)

/** The card options, opened at the pointer each time `at` changes. */
export function CardContextMenu({ card, at }: { card: Card; at: Point }) {
  const { open } = useStore()
  const edit = () => open({ id: card.id, deckId: card.deckId, edit: true })
  return (
    <ContextMenu at={at} onKeyDown={(e) => {
      if (e.key !== 'e' || e.ctrlKey || e.metaKey || e.altKey) return
      e.preventDefault()
      edit()
    }}>
      <CardActions card={card} onEdit={edit} />
    </ContextMenu>
  )
}

function CardActions({ card, onEdit, onTrash }: CardActionsProps) {
  const { save } = useStore()
  const saveNow = (patch: Partial<Card>) => save('card', { ...card, ...patch, updatedAt: Date.now() })
  return (
    <>
      <button onClick={onEdit}><Icon name="edit" /><span>Edit</span><kbd>E</kbd></button>
      <button onClick={() => saveNow({ archived: !card.archived })}><Icon name="archive" /><span>{card.archived ? 'Unarchive' : 'Archive'}</span></button>
      <button onClick={() => {
        saveNow({ trashed: true })
        onTrash?.()
      }}><Icon name="trash" /><span>Move to Trash</span></button>
    </>
  )
}

/** The deck and template of a card. */
function Placement({ card, onChange }: { card: Card; onChange: (patch: Partial<Card>) => void }) {
  const { db } = useStore()
  const decks = Object.values(db.deck).filter((d) => deckPath(d.id, db.deck).every((p) => !p.trashed))
  const label = (id: string) => deckPath(id, db.deck).map((d) => d.name || 'Untitled deck').reverse().join(' / ')
  const setTemplate = (templateId?: string) => {
    const keep = templateId && card.content.trim() && !card.fields.name
    onChange({ templateId, fields: keep ? { ...card.fields, name: card.content } : card.fields })
  }
  return (
    <>
      <label className="pick">
        <Icon name="deck" />
        <select aria-label="Deck" value={card.deckId} onChange={(e) => onChange({ deckId: e.target.value })}>
          {decks.map((d) => <option key={d.id} value={d.id}>{label(d.id)}</option>)}
        </select>
      </label>
      <TemplatePicker value={card.templateId} onChange={setTemplate} />
    </>
  )
}

export function TemplatePicker({ value, onChange }: { value?: string; onChange: (id?: string) => void }) {
  const { db } = useStore()
  return (
    <label className="pick dim">
      <Icon name="template" />
      <select aria-label="Template" value={value ?? ''} onChange={(e) => onChange(e.target.value || undefined)}>
        <option value="">No template</option>
        {Object.values(db.template).map((t) => <option key={t.id} value={t.id}>{t.name || 'Untitled template'}</option>)}
      </select>
    </label>
  )
}

type FieldProps = { field: Field; value?: FieldValue; autoFocus: boolean; onChange: (v: FieldValue) => void }

function FieldInput({ field, value, autoFocus, onChange }: FieldProps) {
  if (field.type === 'boolean')
    return <label><span>{field.name}</span><input type="checkbox" autoFocus={autoFocus} checked={!!value} onChange={(e) => onChange(e.target.checked)} /></label>
  const props = {
    value: String(value ?? ''),
    autoFocus,
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => onChange(e.target.value)
  }
  return (
    <label>
      <span>{field.name}</span>
      {field.multiline ? <textarea rows={3} {...props} /> : <input type={field.type === 'number' ? 'number' : 'text'} step="any" {...props} />}
    </label>
  )
}

type TextEditorProps = { value: string; onChange: (v: string) => void; children?: React.ReactNode }

export function TextEditor({ value, onChange, children }: TextEditorProps) {
  const ref = useRef<HTMLTextAreaElement>(null)
  useEffect(() => ref.current!.setSelectionRange(value.length, value.length), [])
  // execCommand keeps the browser's own undo history.
  const insert = (before: string, after = '') => {
    const el = ref.current!
    const selected = el.value.slice(el.selectionStart, el.selectionEnd)
    el.focus()
    document.execCommand('insertText', false, before + selected + after)
    if (after) el.setSelectionRange(el.selectionEnd - after.length, el.selectionEnd - after.length)
  }
  const actions: [string, string, React.ReactNode, () => void][] = [
    ['Add hidden side', 'd', <><Icon name="plus" /> Add hidden side</>, () => insert('\n---\n')],
    ['Bold', 'b', <b>B</b>, () => insert('**', '**')],
    ['Italic', 'i', <i>I</i>, () => insert('*', '*')],
    ['Hide text', 'l', '{{ }}', () => insert('{{', '}}')]
  ]
  return (
    <div className="editor">
      <textarea ref={ref} aria-label="Card content" autoFocus value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => {
          const action = (e.ctrlKey || e.metaKey) && actions.find(([, key]) => key === e.key.toLowerCase())
          if (!action) return
          e.preventDefault()
          action[3]()
        }} />
      <footer>
        {actions.map(([label, key, face, run]) => (
          <button key={key} className="ghost" aria-label={label} title={`${label} (Ctrl+${key.toUpperCase()})`}
            onMouseDown={(e) => e.preventDefault()} onClick={run}>{face}</button>
        ))}
        <span className="space" />
        {children}
      </footer>
    </div>
  )
}
