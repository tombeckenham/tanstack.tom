import type { FrontMatterData } from '~/utils/documents.server'
import type { SiteMarkdownDocument } from '~/utils/markdown'

export type DocsPage = {
  content?: string
  title: string
  description: string
  keywords?: string
  frameworks: Array<string>
  filePath: string
  frontmatter: FrontMatterData
  document?: SiteMarkdownDocument
}

export type DocsSnapshotPage = DocsPage & {
  document: SiteMarkdownDocument
}

export function requireDocsMarkdown(page: DocsPage) {
  if (page.content === undefined) {
    throw new Error(`Missing markdown content for ${page.filePath}`)
  }

  return page.content
}

export function toHtmlDocsPage(page: DocsPage): DocsPage {
  if (!page.document) {
    return page
  }

  return {
    title: page.title,
    description: page.description,
    keywords: page.keywords,
    frameworks: page.frameworks,
    filePath: page.filePath,
    frontmatter: page.frontmatter,
    document: page.document,
  }
}

export function extractDocsKeywords(value: unknown): string | undefined {
  if (Array.isArray(value)) {
    const normalized = value
      .filter((item): item is string => typeof item === 'string')
      .map((item) => item.trim())
      .filter((item) => item.length > 0)

    return normalized.length > 0 ? normalized.join(', ') : undefined
  }

  if (typeof value === 'string') {
    const trimmed = value.trim()
    return trimmed.length > 0 ? trimmed : undefined
  }

  return undefined
}

export function docsSnapshotAssetPath(
  repo: string,
  branch: string,
  filePath: string,
) {
  const pathWithoutExtension = filePath.replace(/\.md$/i, '')
  const segments = [
    ...repo.split('/'),
    branch,
    ...pathWithoutExtension.split('/'),
  ]

  if (
    segments.length === 0 ||
    segments.some(
      (segment) =>
        segment === '' ||
        segment === '.' ||
        segment === '..' ||
        segment.includes('\\') ||
        segment.includes('\0'),
    )
  ) {
    return null
  }

  return `docs-snapshot/${segments.join('/')}.json`
}

export type DocsSnapshotManifest = {
  paths: Array<string>
  redirects: Record<string, string>
}

export function docsSnapshotMetaPath(
  repo: string,
  branch: string,
  name: 'manifest' | 'config',
) {
  return docsSnapshotAssetPath(repo, branch, `_${name}`)
}

export function isDocsSnapshotManifest(
  value: unknown,
): value is DocsSnapshotManifest {
  if (typeof value !== 'object' || value === null) {
    return false
  }

  if (!('paths' in value) || !('redirects' in value)) {
    return false
  }

  if (!Array.isArray(value.paths) || !value.paths.every(isString)) {
    return false
  }

  if (typeof value.redirects !== 'object' || value.redirects === null) {
    return false
  }

  return Object.values(value.redirects).every(isString)
}

function isString(value: unknown): value is string {
  return typeof value === 'string'
}

export function isDocsSnapshotPage(value: unknown): value is DocsSnapshotPage {
  if (typeof value !== 'object' || value === null) {
    return false
  }

  if (
    !hasString(value, 'title') ||
    !hasString(value, 'description') ||
    !hasString(value, 'filePath')
  ) {
    return false
  }

  if (
    'content' in value &&
    value.content !== undefined &&
    typeof value.content !== 'string'
  ) {
    return false
  }

  if (
    'keywords' in value &&
    value.keywords !== undefined &&
    typeof value.keywords !== 'string'
  ) {
    return false
  }

  if (!('frameworks' in value) || !isStringArray(value.frameworks)) {
    return false
  }

  if (!('frontmatter' in value) || !isFrontMatterData(value.frontmatter)) {
    return false
  }

  return isSiteMarkdownDocument(
    'document' in value ? value.document : undefined,
  )
}

function isSiteMarkdownDocument(value: unknown): value is SiteMarkdownDocument {
  if (!isPlainObject(value)) {
    return false
  }

  return (
    value.type === 'root' &&
    Array.isArray(value.children) &&
    Array.isArray(value.headings)
  )
}

function hasString(value: object, key: string): boolean {
  return key in value && typeof Reflect.get(value, key) === 'string'
}

function isStringArray(value: unknown): value is Array<string> {
  return Array.isArray(value) && value.every((item) => typeof item === 'string')
}

function isFrontMatterData(value: unknown): value is FrontMatterData {
  return isPlainObject(value) && typeof value.description === 'string'
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}
