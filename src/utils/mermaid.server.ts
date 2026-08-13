import { renderMermaidSVG } from 'beautiful-mermaid'
import { replaceMermaidFences, serializeMermaidSsrPayload } from './mermaid-ssr'

const lightTheme = {
  bg: '#ffffff',
  fg: '#111827',
  font: 'Inter',
  transparent: true,
}

const darkTheme = {
  bg: '#030712',
  fg: '#f3f4f6',
  font: 'Inter',
  transparent: true,
}

export function preRenderMermaidMarkdown(content: string) {
  let diagramIndex = 0

  return replaceMermaidFences(content, (code) => {
    const index = diagramIndex
    diagramIndex += 1

    try {
      return serializeMermaidSsrPayload({
        dark: prepareMermaidSvg(
          renderMermaidSVG(code, darkTheme),
          `m${index}d-`,
        ),
        light: prepareMermaidSvg(
          renderMermaidSVG(code, lightTheme),
          `m${index}l-`,
        ),
      })
    } catch {
      return code
    }
  })
}

function prepareMermaidSvg(svg: string, idPrefix: string) {
  return prefixSvgIds(stripGoogleFontImports(svg), idPrefix)
}

function stripGoogleFontImports(svg: string) {
  return svg.replace(
    /@import url\('https:\/\/fonts\.googleapis\.com\/[^']+'\);\s*/g,
    '',
  )
}

function prefixSvgIds(svg: string, prefix: string) {
  return svg
    .replaceAll(/url\(#([^)]+)\)/g, `url(#${prefix}$1)`)
    .replaceAll(/href="#([^"]+)"/g, `href="#${prefix}$1"`)
    .replaceAll(/xlink:href="#([^"]+)"/g, `xlink:href="#${prefix}$1"`)
    .replaceAll(/\bid="([^"]+)"/g, `id="${prefix}$1"`)
}
