import assert from 'node:assert/strict'
import test from 'node:test'
import { createDocsSnapshotPage } from '../src/utils/docs-snapshot-page'
import {
  docsSnapshotAssetPath,
  docsSnapshotMetaPath,
  isDocsSnapshotPage,
  toHtmlDocsPage,
} from '../src/utils/docs-snapshot'

test('docsSnapshotAssetPath maps repo files onto public snapshot JSON', () => {
  assert.equal(
    docsSnapshotAssetPath(
      'tanstack/query',
      'main',
      'docs/framework/react/overview.md',
    ),
    'docs-snapshot/tanstack/query/main/docs/framework/react/overview.json',
  )
})

test('docsSnapshotAssetPath rejects path traversal', () => {
  assert.equal(
    docsSnapshotAssetPath('tanstack/query', 'main', '../secret.md'),
    null,
  )
})

test('createDocsSnapshotPage parses markdown once for request-time rendering', () => {
  const page = createDocsSnapshotPage(
    `---
title: Overview
description: Query overview
---

# Overview

Use \`useQuery\`.
`,
    'docs/framework/react/overview.md',
  )

  assert.equal(page.title, 'Overview')
  assert.equal(page.filePath, 'docs/framework/react/overview.md')
  assert.equal(page.document.type, 'root')
  assert.ok(page.document.headings.length > 0)
  assert.equal(isDocsSnapshotPage(page), true)

  const htmlPage = toHtmlDocsPage(page)
  assert.equal(htmlPage.content, undefined)
  assert.equal(htmlPage.document?.type, 'root')
})

test('docsSnapshotMetaPath writes manifest and config beside pages', () => {
  assert.equal(
    docsSnapshotMetaPath('tanstack/query', 'main', 'manifest'),
    'docs-snapshot/tanstack/query/main/_manifest.json',
  )
  assert.equal(
    docsSnapshotMetaPath('tanstack/query', 'main', 'config'),
    'docs-snapshot/tanstack/query/main/_config.json',
  )
})
