import snapshotJson from '../generated/docs-snapshot.json'

type DocsSnapshotEntry = {
  content: string
  gitRef: string
  path: string
  repo: string
}

const snapshotEntries = snapshotJson as Array<DocsSnapshotEntry>

const snapshotByKey = new Map<string, string>()

for (const entry of snapshotEntries) {
  snapshotByKey.set(
    docsSnapshotKey(entry.repo, entry.gitRef, entry.path),
    entry.content,
  )
}

export function docsSnapshotKey(repo: string, gitRef: string, path: string) {
  return `${repo}@${gitRef}:${path}`
}

export function readDocsSnapshot(
  repo: string,
  gitRef: string,
  path: string,
): string | undefined {
  return snapshotByKey.get(docsSnapshotKey(repo, gitRef, path))
}

export function hasDocsSnapshot(repo: string, gitRef: string, path: string) {
  return snapshotByKey.has(docsSnapshotKey(repo, gitRef, path))
}

export function docsSnapshotSize() {
  return snapshotByKey.size
}
