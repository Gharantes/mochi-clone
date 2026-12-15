import { fillTemplate, sides } from '../core/card.ts'
import type { Field, Template } from '../core/types.ts'
import { TextEditor } from './CardPage.tsx'
import { Markdown } from './Markdown.tsx'
import { useDraft, useStore } from './store.ts'

export function TemplatesPage({ id }: { id?: string }) {
  const { db, go, save } = useStore()
  const add = () => {
    const template: Template = {
      id: crypto.randomUUID(),
      name: 'New template',
      content: '<< Front >>\n---\n<< Back >>',
      fields: [
        { id: 'name', name: 'Front', type: 'text' },
        { id: crypto.randomUUID(), name: 'Back', type: 'text', multiline: true }
      ]
    }
    save('template', template)
    go({ name: 'templates', id: template.id })
  }
  return (
    <section>
      <h1>Templates</h1>
      <div className="bar">
        {Object.values(db.template).map((t) => (
          <button key={t.id} aria-current={t.id === id} onClick={() => go({ name: 'templates', id: t.id })}>{t.name || 'Untitled template'}</button>
        ))}
        <button className="primary" onClick={add}>New template</button>
      </div>
      {id && db.template[id] && <TemplateEditor key={id} initial={db.template[id]} />}
    </section>
  )
}

function TemplateEditor({ initial }: { initial: Template }) {
  const { db, go, save, remove } = useStore()
  const [template, update] = useDraft(initial, (t) => save('template', t))
  const { fields } = template
  const setField = (id: string, patch: Partial<Field>) => update({ fields: fields.map((f) => (f.id === id ? { ...f, ...patch } : f)) })

  const rename = (field: Field, input: HTMLInputElement) => {
    const name = input.value.trim()
    if (name === field.name) return
    if (!name || /[<>]/.test(name) || fields.some((f) => f.name === name)) {
      input.value = field.name
      return
    }
    const content = template.content.replace(/<<([#^/]?)\s*([^>]+?)\s*>>/g, (all, sign, used) => (used === field.name ? `<<${sign} ${name} >>` : all))
    update({ content, fields: fields.map((f) => (f.id === field.id ? { ...f, name } : f)) })
  }
  const addField = () => {
    let n = fields.length + 1
    while (fields.some((f) => f.name === `Field ${n}`)) n++
    update({ fields: [...fields, { id: crypto.randomUUID(), name: `Field ${n}`, type: 'text' }] })
  }
  const cardsUsing = Object.values(db.card).filter((c) => c.templateId === template.id).length
  const destroy = () => {
    if (cardsUsing) return alert(`${cardsUsing} cards use this template (including cards in the trash). Switch or delete them first.`)
    if (!confirm('Delete this template? This cannot be undone.')) return
    for (const deck of Object.values(db.deck)) if (deck.templateId === template.id) save('deck', { ...deck, templateId: undefined })
    go({ name: 'templates' })
    // Runs after the editor's last save.
    setTimeout(() => remove([{ kind: 'template', id: template.id }]))
  }
  return (
    <>
      <div className="bar">
        <input className="title" aria-label="Template name" value={template.name} onChange={(e) => update({ name: e.target.value })} />
        <button onClick={destroy}>Delete template</button>
      </div>
      <div className="split">
        <div className="fields">
          <TextEditor value={template.content} onChange={(content) => update({ content })} />
          <h2>Fields</h2>
          {fields.map((f) => (
            <div className="bar" key={f.id}>
              <input key={f.name} aria-label="Field name" defaultValue={f.name} onBlur={(e) => rename(f, e.target)} />
              <select aria-label="Field type" value={f.type} onChange={(e) => setField(f.id, { type: e.target.value })}>
                <option value="text">Text</option>
                <option value="boolean">Checkbox</option>
                <option value="number">Number</option>
                {!['text', 'boolean', 'number'].includes(f.type) && <option value={f.type}>{f.type} (not supported)</option>}
              </select>
              {f.type === 'text' && (
                <label className="check"><input type="checkbox" checked={!!f.multiline} onChange={(e) => setField(f.id, { multiline: e.target.checked })} /> Tall</label>
              )}
              {f.id === 'name' ? <small>Main field</small> : (
                <button onClick={() => confirm(`Remove the field "${f.name}"?`) && update({ fields: fields.filter((x) => x.id !== f.id) })}>Remove</button>
              )}
            </div>
          ))}
          <button onClick={addField}>Add field</button>
          <p className="hint">{'Use << Field >> to show a field, and <<# Field >>…<</ Field >> to show text only when it is filled.'}</p>
        </div>
        <div className="card">
          {sides(fillTemplate(template, Object.fromEntries(fields.map((f) => [f.id, f.name])))).map((s, i) => <Markdown key={i} text={s} />)}
        </div>
      </div>
    </>
  )
}
