import removeMarkdown from 'remove-markdown'
import { extractFrontMatter } from './documents.server'
import { extractDocsKeywords, type DocsSnapshotPage } from './docs-snapshot'
import { parseSiteMarkdown } from './markdown'
import { extractFrameworksFromMarkdown } from './markdown/filterFrameworkContent'

export function createDocsSnapshotPage(
  rawFile: string,
  filePath: string,
): DocsSnapshotPage {
  const frontMatter = extractFrontMatter(rawFile)
  const description =
    frontMatter.userDescription ?? removeMarkdown(frontMatter.excerpt ?? '')

  return {
    content: frontMatter.content,
    title: frontMatter.data.title ?? 'Untitled',
    description,
    keywords: extractDocsKeywords(frontMatter.data.keywords),
    frameworks: extractFrameworksFromMarkdown(frontMatter.content),
    filePath,
    frontmatter: frontMatter.data,
    document: parseSiteMarkdown(frontMatter.content),
  }
}
