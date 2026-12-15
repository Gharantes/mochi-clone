import assert from 'node:assert/strict'
import { test } from 'node:test'
import { strToU8, zipSync } from 'fflate'
import { cardName, fillTemplate, queues, search, tracks } from '../src/core/card.ts'
import { addDays, forget, learn, remember, toDay } from '../src/core/schedule.ts'
import type { Card, Db } from '../src/core/types.ts'
import { parseMochi, writeMochi } from '../src/main/mochi.ts'

const D = '2026-01-31'
const card = (over: Partial<Card> = {}): Card => ({
  id: 'c', deckId: 'd', content: 'Front\n---\nBack', fields: {}, createdAt: 0, updatedAt: 0, reviews: {}, missed: {}, ...over
})
const last = (c: Card, track = '') => c.reviews[track].at(-1)!

test('on-time reviews double the interval', () => {
  let c = learn(card(), '', D)
  assert.equal(last(c).due, D)
  const gaps = []
  for (let i = 0; i < 5; i++) {
    const day = last(c).due
    c = remember(c, '', day)
    gaps.push(last(c).interval)
    assert.equal(last(c).due, addDays(day, last(c).interval!))
  }
  assert.deepEqual(gaps, [1, 2, 4, 8, 16])
})

test('a late review counts the days actually waited', () => {
  const c = card({ reviews: { '': [{ date: D, due: addDays(D, 4), interval: 4, remembered: true }] } })
  assert.equal(last(remember(c, '', addDays(D, 10))).interval, 20)
})

test('a missed card halves, then clears in the missed round without rescheduling', () => {
  const day = addDays(D, 8)
  const c = card({ reviews: { '': [{ date: D, due: day, interval: 8, remembered: true }] } })
  const missed = forget(c, '', day)
  assert.equal(last(missed).interval, 4)
  assert.equal(missed.missed[''], true)
  const cleared = remember(missed, '', day)
  assert.equal(cleared.missed[''], false)
  assert.equal(cleared.reviews[''].length, 2)
  const twice = forget(forget(missed, '', day), '', day)
  assert.equal(twice.reviews[''].length, 3)
  assert.equal(twice.missed[''], true)
})

test('answers before the due date change nothing', () => {
  const c = card({ reviews: { '': [{ date: D, due: addDays(D, 4), interval: 4, remembered: true }] } })
  assert.equal(forget(c, '', D), c)
  assert.equal(remember(c, '', D).reviews[''].length, 1)
})

test('templates fill fields and sections', () => {
  const t = {
    id: 't', name: 'T', content: '<< Front >><<#Note>> (<<Note>>)<</Note>><<^Note>> -<</Note>> << Gone >>',
    fields: [{ id: 'name', name: 'Front', type: 'text' }, { id: 'n', name: 'Note', type: 'text' }]
  }
  assert.equal(fillTemplate(t, { name: 'a $& b', n: 'hi' }), 'a $& b (hi) ')
  assert.equal(fillTemplate(t, { name: 'a' }), 'a - ')
})

test('only numbered clozes split a card', () => {
  assert.deepEqual(tracks('{{a}} {{b}}'), [''])
  assert.deepEqual(tracks('{{10::a}} {{2::b}} {{2::c}}'), ['2', '10'])
  assert.equal(cardName(card({ content: '\n# The {{1::sun}} is **hot**' }), {}), 'The sun is hot')
})

test('queues include subdecks and skip archived and trashed decks', () => {
  const db: Db = {
    deck: {
      d: { id: 'd', name: 'D', sort: 0 },
      sub: { id: 'sub', name: 'S', sort: 0, parentId: 'd' },
      old: { id: 'old', name: 'O', sort: 0, archived: true },
      in: { id: 'in', name: 'I', sort: 0, parentId: 'old' },
      x: { id: 'x', name: 'X', sort: 0, parentId: 'y' },
      y: { id: 'y', name: 'Y', sort: 0, parentId: 'x' }
    },
    template: {},
    card: {
      a: card({ id: 'a', deckId: 'sub' }),
      b: learn(card({ id: 'b' }), '', D),
      c: card({ id: 'c', deckId: 'in' }),
      e: card({ id: 'e', deckId: 'x', content: 'Ação {{1::um}} {{2::dois}}' })
    }
  }
  const ids = (q: { card: Card }[]) => q.map((i) => i.card.id)
  assert.deepEqual(ids(queues(db, D, 'd').fresh), ['a'])
  assert.deepEqual(ids(queues(db, D, 'd').due), ['b'])
  assert.equal(queues(db, D).fresh.length, 3)
  assert.deepEqual(search(db, 'ACAO dois').map((c) => c.id), ['e'])
})

test('imports a .mochi file', () => {
  const when = new Date(2026, 0, 5)
  const data = {
    '~:version': 2,
    '~:templates': { '~#list': [{ '~:id': '~:tmpl0001', '~:name': 'Basic', '~:content': '<<Q>>', '~:fields': {
      '~:name': { '~:id': '~:name', '~:name': 'Q', '~:pos': 'a', '~:options': { '~:multi-line?': true } } } }] },
    '~:decks': [{ '~:id': '~:deck0001', '~:name': 'Deck', '~:cards': { '~#list': [
      { '~:id': '~:card0001', '~:content': '![](@media/a.png) ![](other.png)', '~:tags': { '~#set': [] },
        '~:created-at': { '~#dt': when.getTime() },
        '~:cloze/reviews': { '~i1': [{ '~:date': { '~#dt': when.getTime() }, '~:due': { '~#dt': when.getTime() }, '~:remembered?': true }] } },
      { '~:content': '', '~:template-id': '~:tmpl0001', '~:fields': { '~:name': { '~:id': '~:name', '~:value': 'Hi' } } }
    ] } }],
    '~:cards': [{ '~:content': 'loose', '~:deck-id': '~:missing1' }]
  }
  const out = parseMochi(zipSync({ 'data.json': strToU8(JSON.stringify(data)), 'a.png': new Uint8Array([1, 2]) }))
  const [first, second, loose] = out.cards
  const [stored] = out.media.keys()
  assert.equal(first.content, `![](@media/${stored}) ![](other.png)`)
  assert.equal(first.reviews['1'][0].due, toDay(when))
  assert.equal(first.createdAt, when.getTime())
  assert.equal(second.fields.name, 'Hi')
  assert.equal(out.templates[0].fields[0].multiline, true)
  assert.equal(out.decks.find((d) => d.id === loose.deckId)?.name, 'Imported cards')
  assert.throws(() => parseMochi(zipSync({ 'data.json': strToU8('{"~:version":1}') })), /version/)
})

test('an exported .mochi file imports back unchanged', () => {
  const review = { date: D, due: addDays(D, 2), interval: 1.5, remembered: false, rereview: true, duration: 900 }
  const media = new Map([['0a1b.png', new Uint8Array([1, 2])]])
  const first = parseMochi(writeMochi({
    decks: [
      { id: 'd', name: 'Ação', sort: 0, templateId: 't' },
      { id: 'sub', name: 'Sub', sort: 1, parentId: 'd', archived: true, trashed: true }
    ],
    templates: [{ id: 't', name: 'T', content: '<<Q>>', fields: [
      { id: 'name', name: 'Q', type: 'text', multiline: true }, { id: 'ok', name: 'Ok', type: 'boolean' }, { id: 'n', name: 'N', type: 'number' }
    ] }],
    cards: [
      card({ content: '~:x ^y {{1::a}} ![](@media/0a1b.png)', pos: 'a', createdAt: 5, updatedAt: 6, archived: true,
        reviews: { '': [review], reverse: [review], '1': [review, review] }, missed: { '': true, reverse: true, '1': true, '2': false } }),
      card({ id: 'c2', deckId: 'sub', templateId: 't', content: '', fields: { name: 'Hi', ok: false, n: 1.5 }, trashed: true })
    ],
    media
  }))
  const [a, b] = first.cards
  const [stored] = first.media.keys()
  assert.deepEqual(first.media.get(stored), new Uint8Array([1, 2]))
  assert.equal(a.content, `~:x ^y {{1::a}} ![](@media/${stored})`)
  assert.deepEqual(a.reviews, { '': [review], reverse: [review], '1': [review, review] })
  assert.deepEqual(a.missed, { '': true, reverse: true, '1': true, '2': false })
  assert.deepEqual([a.deckId, a.pos, a.createdAt, a.updatedAt, a.archived, a.trashed], ['d', 'a', 5, 6, true, false])
  assert.deepEqual([b.deckId, b.templateId, b.fields, b.trashed], ['sub', 't', { name: 'Hi', ok: false, n: 1.5 }, true])
  assert.deepEqual(first.decks.map((d) => [d.id, d.name, d.parentId, d.templateId, d.archived, d.trashed]),
    [['d', 'Ação', undefined, 't', false, false], ['sub', 'Sub', 'd', undefined, true, true]])
  assert.deepEqual(first.templates[0].fields.map((f) => [f.id, f.type, f.multiline]),
    [['name', 'text', true], ['ok', 'boolean', false], ['n', 'number', false]])
  assert.deepEqual(parseMochi(writeMochi(first)), first)
})
