import * as React from 'react'
import { twMerge } from 'tailwind-merge'
import { parseMermaidSsrPayload } from '~/utils/mermaid-ssr'

export function MermaidBlock({
  className,
  code,
  style,
  title,
}: {
  className?: string
  code: string
  isEmbedded?: boolean
  showTypeCopyButton?: boolean
  style?: React.CSSProperties
  title?: string
}) {
  const payload = parseMermaidSsrPayload(code)

  if (!payload) {
    return (
      <div
        className={twMerge(
          'not-prose rounded-md border border-red-500/30 bg-red-50 px-4 py-3 text-sm text-red-800 dark:bg-red-950/40 dark:text-red-200',
          className,
        )}
        role="alert"
        style={style}
      >
        Failed to render mermaid diagram
      </div>
    )
  }

  return (
    <div
      aria-label={title ?? 'Mermaid diagram'}
      className={twMerge(
        'mermaid-block not-prose w-full max-w-full overflow-x-auto rounded-md border border-gray-500/20 bg-white p-4 dark:bg-gray-950 [&_svg]:mx-auto [&_svg]:max-w-none',
        className,
      )}
      role="img"
      style={style}
    >
      <div
        className="dark:hidden"
        dangerouslySetInnerHTML={{ __html: payload.light }}
      />
      <div
        className="hidden dark:block"
        dangerouslySetInnerHTML={{ __html: payload.dark }}
      />
    </div>
  )
}
