import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'

const source = await readFile(
  new URL('../src/renderer/src/components/FeedbackDialog/index.vue', import.meta.url),
  'utf8'
)

test('teleported feedback dialog styles target the global dialog root', () => {
  assert.match(source, /:global\(\.feedback-dialog\)\s*\{[^}]*--fd-ease-out:/s)
  assert.match(source, /:global\(\.feedback-dialog \.el-dialog__body\)/)
  assert.doesNotMatch(source, /:deep\(\.feedback-dialog/)
})

test('bundling shared dialog styles after feedback styles preserves its full-width form', async () => {
  const defaults = await readFile(
    new URL('../src/renderer/src/styles/design-tokens.css', import.meta.url),
    'utf8'
  )
  // Equal specificity made the form acquire a second gutter only in the built renderer.
  assert.doesNotMatch(defaults, /\.ds-dialog\s+\.el-dialog__(?:header|body)\s*\{[^}]*\bpadding:/s)
  assert.match(source, /:global\(\.feedback-dialog \.el-dialog__body\)\s*\{[^}]*\bpadding: 0;/s)
})
