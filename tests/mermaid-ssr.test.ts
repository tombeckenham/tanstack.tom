import assert from 'node:assert/strict'
import test from 'node:test'
import { preRenderMermaidMarkdown } from '../src/utils/mermaid.server'
import {
  hasMermaidFence,
  parseMermaidSsrPayload,
  replaceMermaidFences,
  serializeMermaidSsrPayload,
} from '../src/utils/mermaid-ssr'

test('replaceMermaidFences leaves non-mermaid fences alone', () => {
  const markdown = ['```ts', 'const mermaid = true', '```', '', 'text'].join(
    '\n',
  )

  assert.equal(
    replaceMermaidFences(markdown, () => 'should-not-run'),
    markdown,
  )
  assert.equal(hasMermaidFence(markdown), false)
})

test('replaceMermaidFences rewrites mermaid bodies and skips other fences', () => {
  const markdown = [
    '```ts',
    "console.log('mermaid')",
    '```',
    '',
    '```mermaid',
    'graph TD',
    'A --> B',
    '```',
  ].join('\n')

  const rewritten = replaceMermaidFences(markdown, (code) => `RENDERED:${code}`)

  assert.match(rewritten, /```ts\nconsole\.log\('mermaid'\)\n```/)
  assert.match(rewritten, /```mermaid\nRENDERED:graph TD\nA --> B\n```/)
})

test('replaceMermaidFences ignores mermaid fences nested in a longer fence', () => {
  const markdown = [
    '````md',
    '```mermaid',
    'graph LR',
    'A --> B',
    '```',
    '````',
  ].join('\n')

  assert.equal(
    replaceMermaidFences(markdown, () => 'should-not-run'),
    markdown,
  )
})

test('parseMermaidSsrPayload only accepts the site payload', () => {
  const payload = serializeMermaidSsrPayload({
    dark: '<svg id="dark"></svg>',
    light: '<svg id="light"></svg>',
  })

  assert.deepEqual(parseMermaidSsrPayload(payload), {
    _tanstackMermaidSsr: 1,
    dark: '<svg id="dark"></svg>',
    light: '<svg id="light"></svg>',
  })
  assert.equal(parseMermaidSsrPayload('graph LR\nA --> B'), undefined)
  assert.equal(parseMermaidSsrPayload('{ "light": "<svg></svg>" }'), undefined)
})

test('preRenderMermaidMarkdown emits light and dark SVGs', () => {
  const markdown = [
    '```mermaid',
    'graph LR',
    '    A[Playwright] --> B[TanStack Start App]',
    '```',
  ].join('\n')

  const rendered = preRenderMermaidMarkdown(markdown)
  const payload = parseMermaidSsrPayload(
    rendered.split('\n').slice(1, -1).join('\n'),
  )

  if (!payload) {
    assert.fail('expected a mermaid SSR payload')
  }

  assert.match(payload.light, /<svg[\s\S]*Playwright/)
  assert.match(payload.dark, /<svg[\s\S]*Playwright/)
  assert.match(payload.light, /--fg:#111827/)
  assert.match(payload.dark, /--fg:#f3f4f6/)
  assert.doesNotMatch(payload.light, /fonts\.googleapis\.com/)
  assert.match(payload.light, /id="m0l-arrowhead"/)
  assert.match(payload.dark, /id="m0d-arrowhead"/)
})
