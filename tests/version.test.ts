import assert from 'node:assert/strict'
import { test } from 'node:test'
import { newestWith } from '../src/core/version.ts'

test('updates come from the newest release built for this system', () => {
  const release = (tag_name: string, files: string[], prerelease = false) => ({ tag_name, prerelease, assets: files.map((name) => ({ name })) })
  const releases = [
    release('v0.9.0', ['latest.yml', 'latest-linux.yml']),
    release('v0.11.0', ['latest-linux.yml']),
    release('v0.10.0', ['latest.yml']),
    release('v2.0.0', ['latest.yml', 'latest-linux.yml'], true),
    release('nightly', ['latest.yml'])
  ]
  assert.equal(newestWith(releases, 'latest-linux.yml'), '0.11.0')
  assert.equal(newestWith(releases, 'latest.yml'), '0.10.0')
  assert.equal(newestWith([], 'latest.yml'), undefined)
})
