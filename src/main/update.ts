import { app, dialog, net, type BrowserWindow } from 'electron'
import { autoUpdater } from 'electron-updater'
import { compareVersions, newestWith, type Release } from '../core/version.ts'

const REPO = 'Gharantes/mochi-clone'
// Written by electron-builder; a release has it only when it was built for that system.
const FEED_FILE = process.platform === 'win32' ? 'latest.yml' : 'latest-linux.yml'

autoUpdater.autoDownload = false
// GitHub does not support the partial downloads the updater tries first.
autoUpdater.disableDifferentialDownload = true

/** Downloads a newer version if the user agrees. Returns a message when there is none, null when cancelled, true when ready. */
export async function downloadUpdate(window: BrowserWindow): Promise<string | null | true> {
  if (!autoUpdater.isUpdaterActive()) throw new Error('Updates only work in the installed app.')
  const response = await net.fetch(`https://api.github.com/repos/${REPO}/releases?per_page=100`, { signal: AbortSignal.timeout(15_000) })
  if (!response.ok) throw new Error(`GitHub answered with error ${response.status}.`)
  const current = app.getVersion()
  const newest = newestWith((await response.json()) as Release[], FEED_FILE)
  if (!newest || compareVersions(newest, current) <= 0) return `You have the latest version (${current}).`

  const choice = await dialog.showMessageBox(window, {
    type: 'question',
    message: `Version ${newest} is available.`,
    detail: `You have ${current}. The app will close and reopen when the download is done.`,
    buttons: ['Update', 'Cancel'],
    defaultId: 0,
    cancelId: 1
  })
  if (choice.response === 1) return null

  const progress = ({ percent }: { percent: number }) => window.isDestroyed() || window.webContents.send('update-progress', Math.floor(percent))
  autoUpdater.on('download-progress', progress)
  try {
    autoUpdater.setFeedURL({ provider: 'generic', url: `https://github.com/${REPO}/releases/download/v${newest}` })
    await autoUpdater.checkForUpdates()
    await autoUpdater.downloadUpdate()
  } finally {
    autoUpdater.off('download-progress', progress)
  }
  return true
}

/** Installs the downloaded version and reopens the app. Call it once the window is closed. */
export function installUpdate() {
  autoUpdater.once('error', (e) => dialog.showErrorBox('Update failed', e.message))
  // The new copy starts before this one ends, and would exit if the lock were still held.
  app.releaseSingleInstanceLock()
  autoUpdater.quitAndInstall()
}
