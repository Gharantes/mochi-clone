import { app, BrowserWindow, ipcMain, shell } from 'electron'
import { exec, execFile } from 'node:child_process'
import { join } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import { promisify } from 'node:util'
import { compareVersions, isVersion } from '../../src/core/version.ts'
import { summarize, versionProblem, type Job, type Row } from './release.ts'

type Platforms = 'both' | 'linux' | 'windows'
interface Progress { value: number; rows: Row[]; note?: string }

const REPO = 'repos/{owner}/{repo}'
// Git must fail instead of waiting for a password in the hidden terminal.
process.env.GIT_TERMINAL_PROMPT = '0'

const run = async (command: string, ...args: string[]) => (await promisify(execFile)(command, args)).stdout.trimEnd()
const github = async (...args: string[]) => JSON.parse(await run('gh', 'api', ...args))

function errorText(e: any): string {
  if (e.code === 'ENOENT') return `"${e.path}" is not installed on this computer.`
  return e.stderr?.trim() || e.message
}

async function getStatus() {
  const [branch, changes, tags, releases] = await Promise.all([
    run('git', 'branch', '--show-current'),
    run('git', 'status', '--porcelain'),
    run('git', 'ls-remote', '--tags', '--refs', 'origin'),
    // shortcut: reads the newest 100 releases, add paging when there are more
    github(`${REPO}/releases?per_page=100`),
    run('git', 'fetch', 'origin', 'main')
  ])
  const [behind, ahead] = (await run('git', 'rev-list', '--left-right', '--count', 'origin/main...HEAD')).split('\t').map(Number)

  const previous = new Map<string, { date: string | null; platforms: string[] }>()
  for (const line of tags.split('\n')) previous.set(line.split('refs/tags/v')[1] ?? '', { date: null, platforms: [] })
  for (const r of releases) {
    const has = (ending: string) => r.assets.some((a: { name: string }) => a.name.endsWith(ending))
    previous.set(r.tag_name.replace(/^v/, ''), {
      date: r.published_at,
      platforms: [has('.AppImage') && 'Linux', has('.exe') && 'Windows'].filter(Boolean)
    })
  }

  return {
    previous: [...previous].filter(([version]) => isVersion(version)).sort(([a], [b]) => compareVersions(b, a))
      .map(([version, info]) => ({ version, ...info })),
    changes: changes ? changes.split('\n').map((line) => line.slice(3)) : [],
    ahead,
    problem: branch !== 'main' ? `You are on "${branch}". Switch to main to release.`
      : behind ? `GitHub has ${behind} commit(s) you do not have. Run "git pull" first.`
      : changes ? 'Commit or stash these files first:'
      : null
  }
}

async function commitVersion(version: string) {
  try {
    await promisify(exec)(`npm version ${version} --no-git-tag-version --allow-same-version`)
    if (await run('git', 'status', '--porcelain')) await run('git', 'commit', '-am', `Release ${version}`)
  } catch (e) {
    await run('git', 'checkout', 'HEAD', '--', 'package.json', 'package-lock.json')
    throw e
  }
}

async function startBuild(platforms: Platforms): Promise<{ workflow_run_id: number; html_url: string }> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await github('-X', 'POST', `${REPO}/actions/workflows/release.yml/dispatches`,
        '-f', 'ref=main', '-f', `inputs[platforms]=${platforms}`, '-F', 'return_run_details=true')
    } catch (e) {
      // GitHub takes a few seconds to notice a workflow file that was just pushed.
      if (attempt === 5 || !errorText(e).includes('HTTP 404')) throw e
      await sleep(3000)
    }
  }
}

let pushing = false

async function release(version: string, platforms: Platforms, send: (progress: Progress) => void) {
  const builds = (platforms === 'both' ? ['linux', 'windows'] : [platforms]).map((p) => `Build ${p}`)
  const report = (value: number, push: Row, jobs: Job[] = [], note?: string) => {
    const remote = summarize(jobs, builds)
    send({ value: value + remote.value * 0.95, rows: [push, ...remote.rows], note })
  }
  const local = (value: number, detail: string) => report(value, { name: 'Send to GitHub', state: 'running', detail })

  let started
  pushing = true
  try {
    local(0, 'Checking the repository')
    const { problem, previous } = await getStatus()
    const blocked = problem ?? versionProblem(version, previous.map((p) => p.version))
    if (blocked) throw new Error(blocked)
    local(0.01, 'Saving the version number')
    await commitVersion(version)
    local(0.02, 'Pushing main')
    await run('git', 'push', 'origin', 'main')
    local(0.04, 'Starting the build')
    started = await startBuild(platforms)
  } finally {
    pushing = false
  }

  const sent: Row = { name: 'Send to GitHub', state: 'done', detail: 'Done' }
  let jobs: Job[] = []
  for (;;) {
    try {
      const { status, conclusion } = await github(`${REPO}/actions/runs/${started.workflow_run_id}`)
      jobs = (await github(`${REPO}/actions/runs/${started.workflow_run_id}/jobs`)).jobs
      report(0.05, sent, jobs)
      if (status === 'completed') {
        if (conclusion === 'success') return { url: started.html_url.replace(/\/actions\/.*/, `/releases/tag/v${version}`) }
        return { url: started.html_url, error: `The build did not finish (${conclusion}). ${version} was not released, so you can use it again.` }
      }
    } catch (e) {
      report(0.05, sent, jobs, `Could not reach GitHub, trying again. ${errorText(e)}`)
    }
    await sleep(3000)
  }
}

app.whenReady().then(() => {
  const window = new BrowserWindow({
    width: 560,
    height: 680,
    title: 'New release',
    autoHideMenuBar: true,
    webPreferences: { preload: join(import.meta.dirname, 'preload.js'), sandbox: true }
  })
  window.on('close', (e) => pushing && e.preventDefault())

  const fail = (e: unknown) => ({ error: errorText(e) })
  ipcMain.handle('status', () => getStatus().catch(fail))
  ipcMain.handle('version-problem', (_, version: string, used: string[]) => versionProblem(version, used))
  ipcMain.handle('release', (e, version: string, platforms: Platforms) =>
    release(version, platforms, (progress) => e.sender.send('progress', progress)).catch(fail))
  ipcMain.handle('open', (_, url: string) => shell.openExternal(url))
  window.loadFile(join(import.meta.dirname, 'index.html'))
})
