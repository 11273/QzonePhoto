import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { createHash } from 'node:crypto'
import test from 'node:test'
import { ensureLinuxFfmpeg, linuxBuild } from '../build/ensure-linux-ffmpeg.mjs'

test('Linux FFmpeg preparation leaves other platforms alone and reuses verified binaries offline', async (t) => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'qzone-ffmpeg-test-'))
  t.after(() => fs.rm(directory, { recursive: true, force: true }))
  const destination = path.join(directory, 'ffmpeg')
  const existing = Buffer.from('verified test binary')
  await fs.writeFile(destination, existing)
  const build = { ...linuxBuild, binarySha256: createHash('sha256').update(existing).digest('hex') }
  const fetchImpl = () => assert.fail('an unchanged installation must not download anything')
  for (const [platform, arch] of [
    ['darwin', 'arm64'],
    ['win32', 'x64'],
    ['linux', 'arm64'],
    ['linux', 'x64']
  ]) {
    assert.equal(await ensureLinuxFfmpeg({ platform, arch, destination, build, fetchImpl }), false)
  }
  assert.deepEqual(await fs.readFile(destination), existing)
})

test('a corrupt Linux FFmpeg download cannot replace the existing binary or leave staged files', async (t) => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'qzone-ffmpeg-test-'))
  t.after(() => fs.rm(directory, { recursive: true, force: true }))
  const destination = path.join(directory, 'ffmpeg')
  await fs.writeFile(destination, 'original')
  await assert.rejects(
    ensureLinuxFfmpeg({
      platform: 'linux',
      arch: 'x64',
      destination,
      fetchImpl: async (url) => {
        assert.equal(url, linuxBuild.url)
        return new Response('corrupt archive')
      }
    }),
    /archive checksum mismatch/
  )
  assert.equal(await fs.readFile(destination, 'utf8'), 'original')
  assert.deepEqual(await fs.readdir(directory), ['ffmpeg'])
})
