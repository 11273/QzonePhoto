import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import { build } from 'electron-vite'
import electron from 'electron'

test('the production renderer starts at the login screen', { timeout: 60000 }, async (t) => {
  const root = fileURLToPath(new URL('../', import.meta.url))
  const directory = await mkdtemp(join(tmpdir(), 'qzone-production-startup-'))
  t.after(() => rm(directory, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }))
  const outDir = join(directory, 'out')

  await build({ root, logLevel: 'warn', build: { outDir, emptyOutDir: false } })

  const args = [
    ...(process.platform === 'linux' ? ['--no-sandbox'] : []),
    fileURLToPath(new URL('./fixtures/production-startup.mjs', import.meta.url))
  ]
  const env = {
    ...process.env,
    QZONE_DEMO_MODE: '0',
    QZONE_PRODUCTION_STARTUP_DIR: directory
  }
  delete env.ELECTRON_RUN_AS_NODE
  const headless = process.platform === 'linux' && !env.DISPLAY
  const { stdout } = await promisify(execFile)(
    headless ? 'xvfb-run' : electron,
    headless ? ['--auto-servernum', electron, ...args] : args,
    { env, timeout: 25000 }
  )

  assert.match(stdout, /Production login ready/)
})
