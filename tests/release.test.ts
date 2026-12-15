import assert from 'node:assert/strict'
import { test } from 'node:test'
import { summarize, versionProblem, type Job } from '../scripts/release/release.ts'

test('only versions above the highest released one are allowed', () => {
  const used = ['0.9.0', '0.10.0', '0.2.0']
  assert.equal(versionProblem('0.10.1', used), null)
  assert.equal(versionProblem('1.0.0', used), null)
  assert.equal(versionProblem('0.1.0', []), null)
  assert.match(versionProblem('0.2.0', used)!, /already released/)
  assert.match(versionProblem('0.9.5', used)!, /higher than 0\.10\.0/)
  for (const bad of ['', '1', '1.2', 'v1.2.3', '1.2.3-beta', '01.2.3', '1.2.3; ls']) assert.match(versionProblem(bad, used)!, /three numbers/)
})

test('progress follows the GitHub jobs', () => {
  const step = (name: string, status: string, conclusion: string | null = null) => ({ name, status, conclusion })
  const builds = ['Build linux', 'Build windows']
  assert.equal(summarize([], builds).value, 0)

  const jobs: Job[] = [
    { name: 'Build linux', status: 'completed', conclusion: 'success', steps: [] },
    { name: 'Build windows', status: 'in_progress', conclusion: null, steps: [step('Test', 'completed', 'success'), step('Package', 'in_progress')] }
  ]
  const half = summarize(jobs, builds)
  assert.ok(Math.abs(half.value - 0.675) < 1e-9)
  assert.deepEqual(half.rows.map((r) => r.detail), ['Done', 'Step 2 of 2: Package', 'Waiting'])

  const failed: Job = { name: 'Build linux', status: 'completed', conclusion: 'failure', steps: [step('Test', 'completed', 'failure')] }
  assert.deepEqual(summarize([failed], ['Build linux']).rows[0], { name: 'Build linux', state: 'failed', detail: 'Failed at: Test' })
})
