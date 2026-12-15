import MarkdownIt from 'markdown-it'
import { useMemo } from 'react'
import { cardName } from '../core/card.ts'
import { useStore } from './store.ts'

type Env = { track?: string; link: (target: string) => { id: string; kind: string; name: string } | undefined }

const md = new MarkdownIt({ html: false, linkify: true, breaks: true })
const esc = md.utils.escapeHtml

md.inline.ruler.before('link', 'cloze', (state, silent) => {
  if (!state.src.startsWith('{{', state.pos)) return false
  const end = state.src.indexOf('}}', state.pos + 2)
  if (end < 0 || end > state.posMax) return false
  const start = state.pos + 2
  const number = /^(\d+)::/.exec(state.src.slice(start, end))
  if (!silent) {
    const { track } = state.env as Env
    const hidden = track !== undefined && (number?.[1] ?? '') === track
    const open = state.push('cloze_open', 'span', 1)
    open.attrs = hidden
      ? [['class', 'cloze hidden'], ['role', 'button'], ['tabindex', '0'], ['aria-label', 'Hidden text']]
      : [['class', 'cloze']]
    state.push('cloze_inner_open', 'span', 1)
    const max = state.posMax
    state.pos = start + (number?.[0].length ?? 0)
    state.posMax = end
    state.md.inline.tokenize(state)
    state.posMax = max
    state.push('cloze_inner_close', 'span', -1)
    state.push('cloze_close', 'span', -1)
  }
  state.pos = end + 2
  return true
})

md.inline.ruler.before('link', 'wikilink', (state, silent) => {
  const match = /^!?\[\[(?:([^[\]|]*)\|)?([^[\]|]+)\]\]/.exec(state.src.slice(state.pos, state.posMax))
  if (!match) return false
  if (!silent) {
    const target = (state.env as Env).link(match[2].replace(/[:/].*/, ''))
    const token = state.push('html_inline', '', 0)
    const label = esc(match[1] || target?.name || match[2])
    token.content = target
      ? `<a href="#" data-kind="${target.kind}" data-id="${esc(target.id)}">${label}</a>`
      : `<span class="missing">${label}</span>`
  }
  state.pos += match[0].length
  return true
})

md.renderer.rules.image = (tokens, i) => {
  const src = String(tokens[i].attrGet('src') ?? '')
  const local = /^(@media\/)?([^:/#]+\.\w+)/.exec(src)
  const url = esc(local ? `media://file/${local[2]}` : src)
  if (/\.(mp3|ogg|wav|m4a)$/i.test(local?.[2] ?? '')) return `<audio controls src="${url}"></audio>`
  if (/\.(mp4|webm)$/i.test(local?.[2] ?? '')) return `<video controls src="${url}"></video>`
  return `<img src="${url}" alt="${esc(tokens[i].content)}">`
}

md.renderer.rules.link_open = (tokens, i, options, _env, self) => {
  tokens[i].attrSet('target', '_blank')
  return self.renderToken(tokens, i, options)
}

/** Renders card text. `track` is the cloze group to hide; leave it out to show everything. */
export function Markdown({ text, track, revealed }: { text: string; track?: string; revealed?: boolean }) {
  const { db, go } = useStore()
  const html = useMemo(() => {
    const link: Env['link'] = (target) => {
      const card = db.card[target]
      if (card) return { id: target, kind: 'card', name: cardName(card, db.template) }
      if (db.deck[target]) return { id: target, kind: 'deck', name: db.deck[target].name }
    }
    return { __html: md.render(text, { track, link } satisfies Env) }
  }, [text, track, db])

  const activate = (e: React.MouseEvent | React.KeyboardEvent) => {
    const el = e.target as HTMLElement
    const link = el.closest<HTMLElement>('a[data-id]')
    if (link) {
      e.preventDefault()
      const id = link.dataset.id!
      if (link.dataset.kind === 'deck') go({ name: 'deck', id })
      else go({ name: 'card', id, deckId: db.card[id].deckId })
    } else el.closest('.cloze.hidden')?.classList.add('shown')
  }
  return (
    <div
      className={`markdown ${revealed ? 'revealed' : ''}`}
      dangerouslySetInnerHTML={html}
      onClick={activate}
      onKeyDown={(e) => e.key === 'Enter' && activate(e)}
    />
  )
}
