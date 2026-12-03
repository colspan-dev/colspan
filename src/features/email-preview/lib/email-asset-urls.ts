import type { RowNode } from '@/entities/block'
import type { BackgroundImageValue } from '@/entities/style'
import type { CanvasBlockInstance, GeneralTool } from '@/entities/template'

function resolveAssetUrl(value: string, baseUrl: URL) {
  const url = value.trim()
  if (!url || /^(?:[a-z][a-z\d+.-]*:|[?#])/i.test(url))
    return value

  // Older templates use /img/ for files served by the editor's deployment.
  const relativeUrl = /^\/img\/(?:catalog|system)\//.test(url) ? url.slice(1) : url
  try {
    return new URL(relativeUrl, baseUrl).href
  }
  catch {
    return value
  }
}

export function resolveEmailAssetUrls(
  componentsSnapshot: CanvasBlockInstance[],
  generalSnapshot: GeneralTool,
  baseUrl: URL,
) {
  function resolveBackgroundImage(image: BackgroundImageValue | undefined) {
    if (image?.url)
      image.url = resolveAssetUrl(image.url, baseUrl)
  }

  function resolveRows(rows: RowNode[]) {
    for (const row of rows) {
      resolveBackgroundImage(row.settings.backgroundImage)
      for (const cell of row.cells) {
        resolveBackgroundImage(cell.settings.backgroundImage)
        for (const child of cell.children) {
          if (child.type === 'row')
            resolveRows([child])
          else if (child.type === 'image')
            child.src = resolveAssetUrl(child.src, baseUrl)
        }
      }
    }
  }

  if (generalSnapshot.background.image)
    generalSnapshot.background.image = resolveAssetUrl(generalSnapshot.background.image, baseUrl)

  for (const { block } of componentsSnapshot) {
    resolveBackgroundImage(block.settings.backgroundImage)
    resolveRows(block.rows)
  }
}
