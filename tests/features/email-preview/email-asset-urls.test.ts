import type { BackgroundImageValue } from '@/entities/style'
import type { CanvasBlockInstance, GeneralTool } from '@/entities/template'
import { describe, expect, it } from 'vitest'
import { createBlockNode, createCellNode, createImageAtom, createRowNode } from '@/entities/block'
import { resolveEmailAssetUrls } from '@/features/email-preview/lib/email-asset-urls'

function backgroundImage(url: string): BackgroundImageValue {
  return { url, repeat: 'no-repeat', size: 'cover', position: 'center' }
}

describe('email asset URLs', () => {
  it.each(['/', '/app/'])('resolves old and current paths against the editor at %s', (basePath) => {
    const editorBase = new URL(basePath, 'https://editor.example.com')
    const photo = { ...createImageAtom(), src: './img/catalog/photo.png?v=2' }
    const externalImage = { ...createImageAtom(), src: 'https://cdn.example.com/photo.png' }
    const attachedImage = { ...createImageAtom(), src: 'cid:photo' }
    const inlineImage = { ...createImageAtom(), src: 'data:image/gif;base64,R0lGODlh' }
    const protocolRelativeImage = { ...createImageAtom(), src: '//cdn.example.com/second.png' }
    const nestedCell = createCellNode([
      photo,
      externalImage,
      attachedImage,
      inlineImage,
      protocolRelativeImage,
    ])
    nestedCell.settings.backgroundImage = backgroundImage('/img/brand/texture.png')
    const nestedRow = createRowNode([nestedCell])
    nestedRow.settings.backgroundImage = backgroundImage('img/catalog/nested-background.png')
    const row = createRowNode([createCellNode([nestedRow])])
    const block = createBlockNode('Catalog block', [row])
    block.settings.backgroundImage = backgroundImage('img/catalog/section.png')
    const components: CanvasBlockInstance[] = [{ id: 'presetch', version: 1, block }]
    const general: GeneralTool = {
      padding: [0, 0, 0, 0],
      background: {
        image: '/img/system/body.png',
        color: '#FFFFFF',
        repeat: 'no-repeat',
        size: 'cover',
        position: 'center',
      },
      font: 'Arial',
      previewText: '',
    }

    resolveEmailAssetUrls(components, general, editorBase)

    expect(general.background.image).toBe(
      `https://editor.example.com${basePath}img/system/body.png`,
    )
    expect(block.settings.backgroundImage?.url).toBe(
      `https://editor.example.com${basePath}img/catalog/section.png`,
    )
    expect(nestedRow.settings.backgroundImage?.url).toBe(
      `https://editor.example.com${basePath}img/catalog/nested-background.png`,
    )
    expect(nestedCell.settings.backgroundImage?.url).toBe(
      'https://editor.example.com/img/brand/texture.png',
    )
    expect(photo.src).toBe(`https://editor.example.com${basePath}img/catalog/photo.png?v=2`)
    expect(externalImage.src).toBe('https://cdn.example.com/photo.png')
    expect(attachedImage.src).toBe('cid:photo')
    expect(inlineImage.src).toBe('data:image/gif;base64,R0lGODlh')
    expect(protocolRelativeImage.src).toBe('https://cdn.example.com/second.png')
  })
})
