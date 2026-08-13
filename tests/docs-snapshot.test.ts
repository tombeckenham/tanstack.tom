import assert from 'node:assert/strict'
import { test } from 'node:test'
import { getDocsCacheHeaders } from '../src/utils/docs-cache-headers'
import {
  docsSnapshotSize,
  readDocsSnapshot,
} from '../src/utils/docs-snapshot.server'
import { fetchRepoFile } from '../src/utils/documents.server'

test('bundled docs snapshot covers shared library configs and Query overview', () => {
  assert.ok(docsSnapshotSize() > 0)

  const queryConfig = readDocsSnapshot(
    'tanstack/query',
    'main',
    'docs/config.json',
  )
  const queryOverview = readDocsSnapshot(
    'tanstack/query',
    'main',
    'docs/framework/react/overview.md',
  )
  const routerConfig = readDocsSnapshot(
    'tanstack/router',
    'main',
    'docs/router/config.json',
  )
  const routerOverview = readDocsSnapshot(
    'tanstack/router',
    'main',
    'docs/router/overview.md',
  )

  assert.ok(queryConfig && queryConfig.includes('"sections"'))
  assert.ok(queryOverview && queryOverview.includes('useQuery'))
  assert.ok(routerConfig && routerConfig.includes('"sections"'))
  assert.ok(routerOverview && routerOverview.includes('TanStack Router'))
})

test('fetchRepoFile returns the bundled Query overview without waiting on GitHub', async () => {
  const content = await fetchRepoFile(
    'tanstack/query',
    'main',
    'docs/framework/react/overview.md',
  )

  assert.ok(content && content.includes('useQuery'))
  assert.ok(
    readDocsSnapshot(
      'tanstack/query',
      'main',
      'docs/framework/react/overview.md',
    )?.includes('useQuery'),
  )
})

test('fetchRepoFile returns the bundled Router overview on the same path', async () => {
  const content = await fetchRepoFile(
    'tanstack/router',
    'main',
    'docs/router/overview.md',
  )

  assert.ok(content && content.includes('TanStack Router'))
})

test('docs cache headers treat content as immutable', () => {
  const headers = getDocsCacheHeaders({
    libraryId: 'query',
    version: 'latest',
  })
  const versioned = getDocsCacheHeaders({
    libraryId: 'router',
    version: 'v1',
  })

  assert.equal(headers['Cache-Control'], 'public, max-age=31536000, immutable')
  assert.equal(
    headers['Cloudflare-CDN-Cache-Control'],
    'public, max-age=31536000, immutable',
  )
  assert.equal(
    versioned['Cache-Control'],
    'public, max-age=31536000, immutable',
  )
})
