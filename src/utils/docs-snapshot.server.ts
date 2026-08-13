import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { getRequest } from '@tanstack/react-start/server'
import { fetchStaticAsset } from '~/server/runtime/host.server'
import {
  docsSnapshotAssetPath,
  docsSnapshotMetaPath,
  isDocsSnapshotManifest,
  isDocsSnapshotPage,
  type DocsSnapshotManifest,
  type DocsSnapshotPage,
} from './docs-snapshot'

export async function readDocsSnapshot(
  repo: string,
  branch: string,
  filePath: string,
): Promise<DocsSnapshotPage | null> {
  const value = await readDocsSnapshotValue(
    docsSnapshotAssetPath(repo, branch, filePath),
  )

  if (value === null) {
    return null
  }

  if (!isDocsSnapshotPage(value)) {
    throw new Error(`Invalid docs snapshot for ${repo}@${branch}:${filePath}`)
  }

  return value
}

export async function readDocsSnapshotManifest(
  repo: string,
  branch: string,
): Promise<DocsSnapshotManifest | null> {
  const value = await readDocsSnapshotValue(
    docsSnapshotMetaPath(repo, branch, 'manifest'),
  )

  if (value === null) {
    return null
  }

  if (!isDocsSnapshotManifest(value)) {
    throw new Error(`Invalid docs snapshot manifest for ${repo}@${branch}`)
  }

  return value
}

export async function readDocsSnapshotConfig(
  repo: string,
  branch: string,
): Promise<unknown> {
  return readDocsSnapshotValue(docsSnapshotMetaPath(repo, branch, 'config'))
}

async function readDocsSnapshotValue(relativePath: string | null) {
  if (!relativePath) {
    return null
  }

  const fromDisk = await readDocsSnapshotFromDisk(relativePath)

  if (fromDisk !== undefined) {
    return fromDisk
  }

  let request: Request
  try {
    request = getRequest()
  } catch {
    return null
  }

  const response = await fetchStaticAsset(
    new URL(`/${relativePath}`, request.url),
  )

  if (response.status === 404) {
    return null
  }

  if (!response.ok) {
    throw new Error(
      `Failed to read docs snapshot ${relativePath}: ${response.status}`,
    )
  }

  const value: unknown = await response.json()
  return value
}

async function readDocsSnapshotFromDisk(relativePath: string) {
  try {
    const text = await readFile(
      path.join(process.cwd(), 'public', relativePath),
      'utf8',
    )
    const value: unknown = JSON.parse(text)
    return value
  } catch (error) {
    if (isNodeErrnoException(error) && error.code === 'ENOENT') {
      return undefined
    }

    throw error
  }
}

function isNodeErrnoException(error: unknown): error is NodeJS.ErrnoException {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    typeof error.code === 'string'
  )
}
