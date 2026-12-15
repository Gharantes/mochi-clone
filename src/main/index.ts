import { app, BrowserWindow, dialog, ipcMain, protocol, shell } from 'electron'
import { readFileSync, writeFileSync } from 'node:fs'
import { extname, join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { toDay } from '../core/schedule.ts'
import type { Db, Kind, Kinds, Ref } from '../core/types.ts'
import { parseMochi, writeMochi } from './mochi.ts'
import { downloadUpdate, installUpdate } from './update.ts'

const KINDS: Kind[] = ['deck', 'card', 'template']
const MIME: Record<string, string> = {
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.webp': 'image/webp',
  '.svg': 'image/svg+xml', '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg', '.wav': 'audio/wav', '.m4a': 'audio/mp4',
  '.mp4': 'video/mp4', '.webm': 'video/webm'
}

// Two copies of the app would overwrite each other's data.
if (!app.requestSingleInstanceLock()) app.exit()

protocol.registerSchemesAsPrivileged([{ scheme: 'media', privileges: { secure: true, stream: true } }])

let window: BrowserWindow | undefined
let installOnClose = false

function openDatabase() {
  const db = new DatabaseSync(join(app.getPath('userData'), 'cards.db'))
  db.exec(`
    PRAGMA journal_mode = WAL;
    CREATE TABLE IF NOT EXISTS docs (kind TEXT NOT NULL, id TEXT NOT NULL, json TEXT NOT NULL, PRIMARY KEY (kind, id));
    CREATE TABLE IF NOT EXISTS media (name TEXT PRIMARY KEY, body BLOB NOT NULL);
  `)
  const transaction = (run: () => void) => {
    db.exec('BEGIN')
    try {
      run()
      db.exec('COMMIT')
    } catch (e) {
      db.exec('ROLLBACK')
      throw e
    }
  }
  const put = db.prepare('INSERT INTO docs VALUES (?, ?, ?) ON CONFLICT DO UPDATE SET json = excluded.json')
  const del = db.prepare('DELETE FROM docs WHERE kind = ? AND id = ?')
  const has = db.prepare('SELECT 1 FROM docs WHERE kind = ? AND id = ?')
  const all = db.prepare('SELECT kind, id, json FROM docs')
  const putMedia = db.prepare('INSERT OR IGNORE INTO media VALUES (?, ?)')
  const getMedia = db.prepare('SELECT body FROM media WHERE name = ?')
  const allMedia = db.prepare('SELECT name, body FROM media')

  return {
    transaction,
    load(): Db {
      const out: Db = { deck: {}, card: {}, template: {} }
      for (const row of all.all()) out[row.kind as Kind][row.id as string] = JSON.parse(row.json as string)
      return out
    },
    put(kind: Kind, doc: Kinds[Kind]) {
      if (!KINDS.includes(kind) || typeof doc?.id !== 'string') throw new Error('Invalid document')
      put.run(kind, doc.id, JSON.stringify(doc))
    },
    remove: (refs: Ref[]) => transaction(() => refs.forEach((r) => del.run(r.kind, r.id))),
    has: (kind: Kind, id: string) => !!has.get(kind, id),
    putMedia: (name: string, body: Uint8Array) => void putMedia.run(name, body),
    getMedia: (name: string) => getMedia.get(name)?.body as Uint8Array<ArrayBuffer> | undefined,
    allMedia: () => new Map(allMedia.all().map((row) => [row.name as string, row.body as Uint8Array]))
  }
}

async function importMochi(db: ReturnType<typeof openDatabase>): Promise<string | null> {
  const { filePaths } = await dialog.showOpenDialog(window!, {
    properties: ['openFile'],
    filters: [{ name: 'Mochi export', extensions: ['mochi'] }]
  })
  if (!filePaths[0]) return null
  const file = parseMochi(readFileSync(filePaths[0]))
  const docs: [Kind, Kinds[Kind]][] = [
    ...file.decks.map((d): [Kind, Kinds[Kind]] => ['deck', d]),
    ...file.templates.map((t): [Kind, Kinds[Kind]] => ['template', t]),
    ...file.cards.map((c): [Kind, Kinds[Kind]] => ['card', c])
  ]
  const clashes = docs.filter(([kind, doc]) => db.has(kind, doc.id)).length
  let replace = false
  if (clashes) {
    const { response } = await dialog.showMessageBox(window!, {
      type: 'question',
      message: `${clashes} imported items are already here.`,
      detail: 'Replacing them also replaces your review history for those cards.',
      buttons: ['Keep mine', 'Replace', 'Cancel'],
      defaultId: 0,
      cancelId: 2
    })
    if (response === 2) return null
    replace = response === 1
  }
  const added = docs.filter(([kind, doc]) => replace || !db.has(kind, doc.id))
  db.transaction(() => {
    for (const [name, body] of file.media) db.putMedia(name, body)
    for (const [kind, doc] of added) db.put(kind, doc)
  })
  const count = (kind: Kind) => added.filter(([k]) => k === kind).length
  return `Imported ${count('deck')} decks, ${count('card')} cards and ${count('template')} templates.`
}

async function exportMochi(db: ReturnType<typeof openDatabase>): Promise<string | null> {
  const { filePath } = await dialog.showSaveDialog(window!, {
    defaultPath: `mochi-clone-${toDay(new Date())}.mochi`,
    filters: [{ name: 'Mochi export', extensions: ['mochi'] }]
  })
  if (!filePath) return null
  const { deck, card, template } = db.load()
  const [decks, cards, templates] = [Object.values(deck), Object.values(card), Object.values(template)]
  writeFileSync(filePath, writeMochi({ decks, cards, templates, media: db.allMedia() }))
  return `Exported ${decks.length} decks, ${cards.length} cards and ${templates.length} templates.`
}

async function update(): Promise<string | null> {
  const result = await downloadUpdate(window!)
  if (result !== true) return result
  installOnClose = true
  window!.close()
  return null
}

function createWindow() {
  window = new BrowserWindow({
    width: 1100,
    height: 750,
    title: 'Mochi Clone',
    autoHideMenuBar: true,
    webPreferences: { preload: join(__dirname, '../preload/index.js'), sandbox: true }
  })
  window.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:/.test(url)) shell.openExternal(url)
    return { action: 'deny' }
  })
  window.webContents.on('will-navigate', (e) => e.preventDefault())
  // Fires when a card is being edited and has unsaved changes.
  window.webContents.on('will-prevent-unload', (e) => {
    const choice = dialog.showMessageBoxSync(window!, {
      type: 'question',
      message: 'Discard changes?',
      detail: 'The card you are editing has unsaved changes.',
      buttons: ['Keep editing', 'Discard'],
      defaultId: 0,
      cancelId: 0
    })
    if (choice === 1) e.preventDefault()
    else installOnClose = false
  })
  window.on('closed', () => installOnClose && installUpdate())
  const dev = process.env.ELECTRON_RENDERER_URL
  if (dev) window.loadURL(dev)
  else window.loadFile(join(__dirname, '../renderer/index.html'))
}

app.whenReady().then(() => {
  const db = openDatabase()
  protocol.handle('media', (request) => {
    const name = decodeURIComponent(new URL(request.url).pathname.slice(1))
    const body = db.getMedia(name)
    if (!body) return new Response(null, { status: 404 })
    return new Response(body, { headers: { 'content-type': MIME[extname(name)] ?? 'application/octet-stream' } })
  })
  ipcMain.handle('load', () => db.load())
  ipcMain.handle('put', (_, kind, doc) => db.put(kind, doc))
  ipcMain.handle('remove', (_, refs) => db.remove(refs))
  ipcMain.handle('import', () => importMochi(db))
  ipcMain.handle('export', () => exportMochi(db))
  ipcMain.handle('update', () => update())
  createWindow()
  app.on('activate', () => BrowserWindow.getAllWindows().length || createWindow())
})

app.on('second-instance', () => {
  if (window?.isMinimized()) window.restore()
  window?.focus()
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})
