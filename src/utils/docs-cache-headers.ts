import { findLibrary, getBranch } from '~/libraries'
import { docsContentNegotiationVaryHeader } from './http'

const latestDocsCdnCacheControl =
  'public, max-age=86400, stale-while-revalidate=604800'
const versionedDocsCdnCacheControl =
  'public, max-age=604800, stale-while-revalidate=604800'

export function getDocsCacheHeaders({
  libraryId,
  version,
}: {
  libraryId: string
  version: string
}) {
  const library = findLibrary(libraryId)
  const branch = library ? getBranch(library, version) : null
  const isLatestVersion =
    library &&
    (version === 'latest' ||
      version === library.latestVersion ||
      version === library.latestBranch)
  const cacheTags = library
    ? ['docs:all', `docs:${library.id}`, `docs:${library.id}:branch:${branch}`]
    : ['docs:all']

  return {
    'Cache-Control': 'public, max-age=0, must-revalidate',
    'Cloudflare-CDN-Cache-Control': isLatestVersion
      ? latestDocsCdnCacheControl
      : versionedDocsCdnCacheControl,
    'Cache-Tag': cacheTags.join(','),
    Vary: docsContentNegotiationVaryHeader,
  }
}
