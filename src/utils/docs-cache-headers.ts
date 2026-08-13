import { findLibrary, getBranch } from '~/libraries'
import { docsContentNegotiationVaryHeader } from './http'

const docsImmutableCacheControl = 'public, max-age=31536000, immutable'

export function getDocsCacheHeaders({
  libraryId,
  version,
}: {
  libraryId: string
  version: string
}) {
  const library = findLibrary(libraryId)
  const branch = library ? getBranch(library, version) : null
  const cacheTags = library
    ? ['docs:all', `docs:${library.id}`, `docs:${library.id}:branch:${branch}`]
    : ['docs:all']

  return {
    'Cache-Control': docsImmutableCacheControl,
    'Cloudflare-CDN-Cache-Control': docsImmutableCacheControl,
    'Cache-Tag': cacheTags.join(','),
    Vary: docsContentNegotiationVaryHeader,
  }
}
