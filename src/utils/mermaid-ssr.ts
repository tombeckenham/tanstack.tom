export const mermaidSsrMarker = '_tanstackMermaidSsr'

export type MermaidSsrPayload = {
  [mermaidSsrMarker]: 1
  light: string
  dark: string
}

type FenceLine = {
  info: string
  lang: string
  marker: '`' | '~'
  size: number
}

export function serializeMermaidSsrPayload(payload: {
  dark: string
  light: string
}) {
  return JSON.stringify({
    [mermaidSsrMarker]: 1,
    dark: payload.dark,
    light: payload.light,
  } satisfies MermaidSsrPayload)
}

export function parseMermaidSsrPayload(
  code: string,
): MermaidSsrPayload | undefined {
  const trimmed = code.trim()

  if (!trimmed.startsWith('{')) {
    return undefined
  }

  let parsed: unknown

  try {
    parsed = JSON.parse(trimmed)
  } catch {
    return undefined
  }

  if (!isMermaidSsrPayload(parsed)) {
    return undefined
  }

  return parsed
}

export function hasMermaidFence(markdown: string) {
  return findMermaidFences(markdown).length > 0
}

export function replaceMermaidFences(
  markdown: string,
  render: (code: string) => string,
) {
  const fences = findMermaidFences(markdown)

  if (fences.length === 0) {
    return markdown
  }

  const lines = markdown.split('\n')
  let offset = 0

  for (const fence of fences) {
    const replacement = render(fence.code).split('\n')
    const start = fence.bodyStart + offset
    const deleteCount = fence.bodyEnd - fence.bodyStart
    lines.splice(start, deleteCount, ...replacement)
    offset += replacement.length - deleteCount
  }

  return lines.join('\n')
}

function isMermaidSsrPayload(value: unknown): value is MermaidSsrPayload {
  if (typeof value !== 'object' || value === null) {
    return false
  }

  if (!(mermaidSsrMarker in value) || value[mermaidSsrMarker] !== 1) {
    return false
  }

  if (!('light' in value) || !('dark' in value)) {
    return false
  }

  return typeof value.light === 'string' && typeof value.dark === 'string'
}

function findMermaidFences(markdown: string) {
  const lines = markdown.split('\n')
  const fences: Array<{
    bodyEnd: number
    bodyStart: number
    code: string
  }> = []
  let index = 0
  let openFence: FenceLine | undefined

  while (index < lines.length) {
    const fence = parseFenceLine(lines[index] ?? '')

    if (!openFence) {
      if (fence?.lang === 'mermaid') {
        const bodyStart = index + 1
        const bodyEnd = findFenceClose(lines, bodyStart, fence)
        fences.push({
          bodyEnd,
          bodyStart,
          code: lines.slice(bodyStart, bodyEnd).join('\n'),
        })
        index = bodyEnd + 1
        continue
      }

      if (fence) {
        openFence = fence
      }

      index += 1
      continue
    }

    if (isFenceClose(fence, openFence)) {
      openFence = undefined
    }

    index += 1
  }

  return fences
}

function findFenceClose(lines: Array<string>, start: number, open: FenceLine) {
  let index = start

  while (index < lines.length) {
    if (isFenceClose(parseFenceLine(lines[index] ?? ''), open)) {
      return index
    }

    index += 1
  }

  return lines.length
}

function parseFenceLine(line: string): FenceLine | undefined {
  const match = line.match(/^ {0,3}(`{3,}|~{3,})(.*)$/)

  if (!match) {
    return undefined
  }

  const marker = match[1]?.[0]
  const info = match[2]?.trim() ?? ''

  if (marker !== '`' && marker !== '~') {
    return undefined
  }

  return {
    info,
    lang: info.split(/\s+/, 1)[0]?.toLowerCase() ?? '',
    marker,
    size: match[1]?.length ?? 3,
  }
}

function isFenceClose(fence: FenceLine | undefined, open: FenceLine) {
  return (
    fence !== undefined &&
    fence.marker === open.marker &&
    fence.size >= open.size &&
    fence.info === ''
  )
}
