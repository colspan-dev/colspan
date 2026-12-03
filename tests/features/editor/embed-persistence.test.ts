// @vitest-environment jsdom
import type {} from 'vitest/jsdom'
import sampleTemplate from '#/examples/embed-host/sample-template.json'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'
import { TEMPLATE_LOCAL_STORAGE_KEY } from '@/entities/template'

const colorKey = 'card.color-picker.recent.v1'
const initialTemplate = JSON.stringify(sampleTemplate)
const initialColors = '["#112233"]'
const storage = jsdom.window.localStorage
const storagePrototype = jsdom.window.Storage.prototype

async function startup(search: string) {
  window.history.replaceState(null, '', `/${search}`)
  const { general, installed } = await import('@/features/editor/model/state')
  const { usePersistence } = await import('@/features/editor/model/use-persistence')
  const { useHistory } = await import('@/features/editor/model/use-history')
  const { useTemplateIO } = await import('@/features/editor/model/use-template-io')
  const { useColorPalettes } = await import('@/features/editor/model/use-color-palettes')
  const persistence = usePersistence()
  return {
    general,
    installed,
    persistence,
    history: useHistory(),
    io: useTemplateIO(),
    colors: useColorPalettes(),
  }
}

describe('embed persistence', () => {
  beforeEach(() => {
    vi.resetModules()
    vi.stubGlobal('localStorage', storage)
    window.localStorage.setItem(TEMPLATE_LOCAL_STORAGE_KEY, initialTemplate)
    window.localStorage.setItem(colorKey, initialColors)
  })

  afterEach(() => {
    vi.restoreAllMocks()
    window.localStorage.clear()
    vi.unstubAllGlobals()
    window.history.replaceState(null, '', '/')
  })

  it('isolates both keys even when the embed bridge is disabled', async () => {
    const read = vi.spyOn(storagePrototype, 'getItem')
    const write = vi.spyOn(storagePrototype, 'setItem')
    const remove = vi.spyOn(storagePrototype, 'removeItem')
    const { general, installed, persistence, history, io, colors }
      = await startup('?embed=1&targetOrigin=')

    general.previewText = 'Edit before hydration'
    expect(history.canUndo.value).toBe(true)
    expect(persistence.hydrateTemplateFromLocalStorage().ok).toBe(true)
    expect(history.canUndo.value).toBe(false)
    expect(installed.value).toEqual([])
    expect(colors.recentColors.value).toEqual([])

    expect(io.importTemplate(JSON.parse(initialTemplate)).ok).toBe(true)
    expect(io.importTemplateFromJson(initialTemplate).ok).toBe(true)
    general.previewText = 'Transient draft'
    persistence.persistTemplateToLocalStorage()
    colors.rememberColor('#445566')
    expect(colors.recentColors.value).toEqual(['#445566'])
    colors.clearRecentColors()
    expect(colors.recentColors.value).toEqual([])
    await nextTick()

    expect(read).not.toHaveBeenCalled()
    expect(write).not.toHaveBeenCalled()
    expect(remove).not.toHaveBeenCalled()
    expect(window.localStorage.getItem(TEMPLATE_LOCAL_STORAGE_KEY)).toBe(initialTemplate)
    expect(window.localStorage.getItem(colorKey)).toBe(initialColors)
    history.resetHistory()
  })

  it('hydrates, autosaves and updates recent colors in standalone mode', async () => {
    const { general, installed, persistence, history, colors } = await startup('')
    expect(persistence.hydrateTemplateFromLocalStorage().ok).toBe(true)
    expect(history.canUndo.value).toBe(false)
    expect(installed.value[0]?.block.label).toBe(sampleTemplate.canvas.components[0]?.block.label)
    expect(colors.recentColors.value).toEqual(['#112233'])

    general.previewText = 'Standalone draft'
    colors.rememberColor('#445566')
    await nextTick()
    expect(
      JSON.parse(window.localStorage.getItem(TEMPLATE_LOCAL_STORAGE_KEY)!).editor.general
        .previewText,
    ).toBe('Standalone draft')
    expect(JSON.parse(window.localStorage.getItem(colorKey)!)).toEqual(['#445566', '#112233'])

    colors.clearRecentColors()
    expect(window.localStorage.getItem(colorKey)).toBeNull()
    history.resetHistory()
  })
})
