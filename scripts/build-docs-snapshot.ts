import { mkdir, rm, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { getBranch } from '../src/libraries'
import { libraries } from '../src/libraries/libraries'
import type { LibrarySlim } from '../src/libraries/types'
import { createDocsSnapshotPage } from '../src/utils/docs-snapshot-page'
import {
  docsSnapshotAssetPath,
  docsSnapshotMetaPath,
} from '../src/utils/docs-snapshot'
import {
  buildRedirectManifest,
  type RedirectManifestEntry,
} from '../src/utils/redirects'

const SNAPSHOT_ROOT = path.join(process.cwd(), 'public', 'docs-snapshot')
const FETCH_CONCURRENCY = 6
const GITHUB_API = 'https://api.github.com'
const RAW_GITHUB = 'https://raw.githubusercontent.com'

type SnapshotTarget = {
  branch: string
  docsRoot: string
  libraryId: string
  repo: string
}

type GitTreeEntry = {
  path: string
  type: string
}

const onlyFilters = parseOnlyArg(process.argv)

const targets = getSnapshotTargets(libraries, onlyFilters)

if (targets.length === 0) {
  throw new Error(
    onlyFilters
      ? `No snapshot targets matched --only ${onlyFilters.map(formatOnlyFilter).join(',')}`
      : 'No snapshot targets found',
  )
}

await rm(SNAPSHOT_ROOT, { recursive: true, force: true })

let pageCount = 0

for (const target of targets) {
  const markdownPaths = await listDocsMarkdownPaths(target)

  if (markdownPaths.length === 0) {
    throw new Error(
      `No markdown files under ${target.docsRoot} for ${target.repo}@${target.branch}`,
    )
  }

  const pages = await mapWithConcurrency(
    markdownPaths,
    FETCH_CONCURRENCY,
    async (filePath) => {
      const rawFile = await fetchRawFile(target.repo, target.branch, filePath)
      const page = createDocsSnapshotPage(rawFile, filePath)
      const relativePath = docsSnapshotAssetPath(
        target.repo,
        target.branch,
        filePath,
      )

      if (!relativePath) {
        throw new Error(`Invalid snapshot path for ${filePath}`)
      }

      await writeSnapshotJson(relativePath, page)
      return page
    },
  )

  await writeSnapshotJson(
    docsSnapshotMetaPath(target.repo, target.branch, 'manifest'),
    buildSnapshotManifest(pages, target),
  )
  await writeSnapshotJson(
    docsSnapshotMetaPath(target.repo, target.branch, 'config'),
    await loadDocsConfig(target),
  )

  pageCount += pages.length
  console.log(
    `${target.libraryId} ${target.repo}@${target.branch}: ${pages.length} pages`,
  )
}

await writeFile(
  path.join(SNAPSHOT_ROOT, 'index.json'),
  `${JSON.stringify(
    {
      generatedAt: new Date().toISOString(),
      pageCount,
      targets: targets.map((target) => ({
        libraryId: target.libraryId,
        repo: target.repo,
        branch: target.branch,
        docsRoot: target.docsRoot,
      })),
    },
    null,
    2,
  )}\n`,
)

console.log(`Wrote ${pageCount} docs snapshot pages`)

async function writeSnapshotJson(relativePath: string | null, value: unknown) {
  if (!relativePath) {
    throw new Error('Invalid snapshot path')
  }

  const outputPath = path.join(process.cwd(), 'public', relativePath)
  await mkdir(path.dirname(outputPath), { recursive: true })
  await writeFile(outputPath, `${JSON.stringify(value)}\n`)
}

function buildSnapshotManifest(
  pages: Array<ReturnType<typeof createDocsSnapshotPage>>,
  target: SnapshotTarget,
) {
  const paths = new Set<string>()
  const redirectEntries: Array<RedirectManifestEntry> = []

  for (const page of pages) {
    const canonicalPath = canonicalDocsPath(page.filePath, target.docsRoot)

    if (!canonicalPath) {
      continue
    }

    paths.add(canonicalPath)

    const redirectFrom = page.frontmatter.redirectFrom
    if (!redirectFrom) {
      continue
    }

    for (const from of redirectFrom) {
      const normalized = normalizeRedirectPath(from, target.docsRoot)
      if (!normalized || normalized === canonicalPath) {
        continue
      }

      redirectEntries.push({
        from: normalized,
        to: canonicalPath,
        source: page.filePath,
      })
    }
  }

  return {
    paths: Array.from(paths),
    redirects: buildRedirectManifest(redirectEntries, {
      label: `docs snapshot redirects for ${target.repo}@${target.branch}`,
    }),
  }
}

function canonicalDocsPath(filePath: string, docsRoot: string) {
  const normalizedFilePath = filePath.replace(/^\/+/, '')
  const normalizedDocsRoot = docsRoot.replace(/^\/+|\/+$/g, '')
  const prefix = `${normalizedDocsRoot}/`

  if (!normalizedFilePath.startsWith(prefix)) {
    return null
  }

  return normalizedFilePath
    .slice(prefix.length)
    .replace(/\.md$/, '')
    .replace(/\/index$/, '')
}

function normalizeRedirectPath(from: string, docsRoot: string) {
  const trimmed = from.replace(/^\/+|\/+$/g, '')
  const normalizedDocsRoot = docsRoot.replace(/^\/+|\/+$/g, '')

  if (trimmed.startsWith(`${normalizedDocsRoot}/`)) {
    return trimmed.slice(normalizedDocsRoot.length + 1)
  }

  return trimmed
}

async function loadDocsConfig(target: SnapshotTarget) {
  const rawConfig = await fetchRawFileOptional(
    target.repo,
    target.branch,
    `${target.docsRoot.replace(/\/+$/g, '')}/config.json`,
  )

  if (rawConfig === null) {
    return { sections: [] }
  }

  const value: unknown = JSON.parse(rawConfig)

  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new Error(
      `Invalid config.json for ${target.repo}@${target.branch}:${target.docsRoot}`,
    )
  }

  return value
}

function getSnapshotTargets(
  allLibraries: Array<LibrarySlim>,
  filters: Array<OnlyFilter> | null,
) {
  const seen = new Set<string>()
  const targets: Array<SnapshotTarget> = []

  for (const library of allLibraries) {
    if (!library.to || library.availableVersions.length === 0) {
      continue
    }

    for (const version of library.availableVersions) {
      if (filters && !matchesOnlyFilter(library.id, version, filters)) {
        continue
      }

      const branch = getBranch(library, version)
      const docsRoot = library.docsRoot || 'docs'
      const key = `${library.repo}@${branch}:${docsRoot}`

      if (seen.has(key)) {
        continue
      }

      seen.add(key)
      targets.push({
        libraryId: library.id,
        repo: library.repo,
        branch,
        docsRoot,
      })
    }
  }

  return targets
}

type OnlyFilter = {
  libraryId: string
  version?: string
}

function parseOnlyArg(argv: Array<string>) {
  const index = argv.indexOf('--only')

  if (index === -1) {
    return null
  }

  const value = argv[index + 1]

  if (!value || value.startsWith('--')) {
    throw new Error('Expected --only library[,library@version]')
  }

  return value.split(',').map((part) => {
    const [libraryId, version] = part.trim().split('@')

    if (!libraryId) {
      throw new Error(`Invalid --only entry: ${part}`)
    }

    return { libraryId, version }
  })
}

function matchesOnlyFilter(
  libraryId: string,
  version: string,
  filters: Array<OnlyFilter>,
) {
  return filters.some(
    (filter) =>
      filter.libraryId === libraryId &&
      (filter.version === undefined || filter.version === version),
  )
}

function formatOnlyFilter(filter: OnlyFilter) {
  return filter.version
    ? `${filter.libraryId}@${filter.version}`
    : filter.libraryId
}

async function listDocsMarkdownPaths(target: SnapshotTarget) {
  const tree = await fetchGitTree(target.repo, target.branch)
  const docsRoot = target.docsRoot.replace(/\/+$/g, '')
  const prefix = `${docsRoot}/`

  return tree.flatMap((entry) => {
    if (entry.type !== 'blob' || !entry.path.endsWith('.md')) {
      return []
    }

    if (entry.path === `${docsRoot}.md` || entry.path.startsWith(prefix)) {
      return [entry.path]
    }

    return []
  })
}

async function fetchGitTree(repo: string, branch: string) {
  const url = `${GITHUB_API}/repos/${repo}/git/trees/${encodeURIComponent(branch)}?recursive=1`
  const response = await githubFetch(url)
  const value: unknown = await response.json()

  if (!isGitTreeResponse(value)) {
    throw new Error(`Invalid git tree for ${repo}@${branch}`)
  }

  return value.tree
}

async function fetchRawFile(repo: string, branch: string, filePath: string) {
  const url = `${RAW_GITHUB}/${repo}/${branch}/${filePath}`
  const response = await githubFetch(url)
  return response.text()
}

async function fetchRawFileOptional(
  repo: string,
  branch: string,
  filePath: string,
) {
  const url = `${RAW_GITHUB}/${repo}/${branch}/${filePath}`
  const headers = new Headers({
    'User-Agent': 'tanstack.com-docs-snapshot',
    Accept: 'application/vnd.github+json',
  })
  const token = process.env.GITHUB_TOKEN ?? process.env.GITHUB_AUTH_TOKEN

  if (token) {
    headers.set('Authorization', `Bearer ${token}`)
  }

  const response = await fetch(url, { headers })

  if (response.status === 404) {
    return null
  }

  if (!response.ok) {
    throw new Error(`${response.status} ${response.statusText} for ${url}`)
  }

  return response.text()
}

async function githubFetch(url: string) {
  const headers = new Headers({
    'User-Agent': 'tanstack.com-docs-snapshot',
    Accept: 'application/vnd.github+json',
  })
  const token = process.env.GITHUB_TOKEN ?? process.env.GITHUB_AUTH_TOKEN

  if (token) {
    headers.set('Authorization', `Bearer ${token}`)
  }

  const response = await fetch(url, { headers })

  if (!response.ok) {
    throw new Error(`${response.status} ${response.statusText} for ${url}`)
  }

  return response
}

function isGitTreeResponse(
  value: unknown,
): value is { tree: Array<GitTreeEntry> } {
  if (typeof value !== 'object' || value === null || !('tree' in value)) {
    return false
  }

  return (
    Array.isArray(value.tree) &&
    value.tree.every((entry) => {
      if (typeof entry !== 'object' || entry === null) {
        return false
      }

      return (
        'path' in entry &&
        typeof entry.path === 'string' &&
        'type' in entry &&
        typeof entry.type === 'string'
      )
    })
  )
}

async function mapWithConcurrency<T, TResult>(
  values: Array<T>,
  concurrency: number,
  fn: (value: T) => Promise<TResult>,
) {
  const results = new Array<TResult>(values.length)
  let index = 0

  const workers = Array.from(
    { length: Math.min(concurrency, values.length) },
    async () => {
      while (index < values.length) {
        const currentIndex = index
        index += 1
        results[currentIndex] = await fn(values[currentIndex])
      }
    },
  )

  await Promise.all(workers)

  return results
}
