// @vitest-environment jsdom
import type { App } from 'vue'
import type { TemplateExportV1 } from '@/entities/template'
import sampleTemplate from '#/examples/embed-host/sample-template.json'
import Sortable from 'sortablejs'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createApp, defineComponent, h, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { parseTemplateExportJson, TEMPLATE_MAX_JSON_BYTES } from '@/entities/template'
import SpacingTool from '@/features/editor/components/tools/spacing/SpacingTool.vue'
import { useInlineTextEditing } from '@/features/editor/components/tools/text/composables/use-inline-text-editing'
import { general, installed } from '@/features/editor/model/state'
import { useEmbedBridge } from '@/features/editor/model/use-embed-bridge'
import { useHistory } from '@/features/editor/model/use-history'
import { useSelection } from '@/features/editor/model/use-selection'
import { useTemplateIO } from '@/features/editor/model/use-template-io'

const protocol = { namespace: 'colspan-embed', version: 1 }
const origin = 'http://localhost:4174'
const ready = { ...protocol, type: 'ready' }
const embedSearch = `?embed=1&targetOrigin=${encodeURIComponent(origin)}`

function template(label: string, padding = 10) {
  const value: TemplateExportV1 = parseTemplateExportJson(JSON.stringify(sampleTemplate)).payload!
  value.canvas.components[0]!.block.label = label
  value.editor.general.padding = [padding, padding, padding, padding]
  return value
}

const parentPostMessage = vi.fn()
let parent: Window
let app: App | undefined

function dispatch(
  type: string,
  payload?: unknown,
  options?: {
    origin?: string
    source?: Window | null
    envelope?: Record<string, unknown>
  },
) {
  window.dispatchEvent(
    new MessageEvent('message', {
      source: options && 'source' in options ? options.source : parent,
      origin: options?.origin ?? origin,
      data: { ...protocol, type, requestId: type, payload, ...options?.envelope },
    }),
  )
}

function mountBridge(search = embedSearch, onInspectorUnmount = () => {}) {
  window.history.replaceState(null, '', `/${search}`)
  const host = document.createElement('div')
  document.body.append(host)
  const nestedHost = document.createElement('div')
  host.attachShadow({ mode: 'open' }).append(nestedHost)
  const shadow = nestedHost.attachShadow({ mode: 'open' })
  const container = document.createElement('div')
  shadow.append(container)
  const { stopEditing } = useInlineTextEditing()
  const Inspector = defineComponent({
    setup() {
      onBeforeUnmount(onInspectorUnmount)
      return () =>
        h(SpacingTool, {
          'id': 'general-padding',
          'title': 'Padding',
          'value': { padding: general.padding },
          'onUpdate:value': value => (general.padding = value.padding ?? general.padding),
        })
    },
  })
  app = createApp({
    setup() {
      const inspectorKey = ref(0)
      useEmbedBridge(stopEditing, () => {
        inspectorKey.value += 1
      })
      return () => h(Inspector, { key: inspectorKey.value })
    },
  })
  app.mount(container)
  return shadow
}

function startInlineEditing() {
  const block = installed.value[0]!.block
  const row = block.rows[0]!
  const cell = row.cells[0]!
  const atom = cell.children[0]!
  useSelection().selectAtom(block.id, row.id, cell.id, atom.id)
  useInlineTextEditing().startEditing(atom.id)
  return atom.id
}

function editPadding(shadow: ShadowRoot, value: string) {
  const input = shadow.querySelector<HTMLInputElement>('input[aria-label="Padding"]')!
  input.focus()
  input.value = value
  input.dispatchEvent(new Event('input', { bubbles: true }))
  expect(shadow.activeElement).toBe(input)
  return input
}

function pointerEvent(type: string, clientX: number) {
  return Object.assign(new MouseEvent(type, { bubbles: true, clientX }), {
    pointerId: 1,
    pointerType: 'mouse',
  })
}

async function reply(type: string, requestId = type) {
  await vi.waitFor(() => {
    expect(
      parentPostMessage.mock.calls.some(
        ([data]) => data.type === `${type}:result` && data.requestId === requestId,
      ),
    ).toBe(true)
  })
  return parentPostMessage.mock.calls.find(
    ([data]) => data.type === `${type}:result` && data.requestId === requestId,
  )!
}

describe('embed bridge', () => {
  beforeEach(() => {
    const frame = document.createElement('iframe')
    document.body.append(frame)
    parent = frame.contentWindow!
    vi.spyOn(window, 'parent', 'get').mockReturnValue(parent)
    vi.spyOn(parent, 'postMessage').mockImplementation(parentPostMessage)
    useTemplateIO().applyImportedTemplate(template('Email A'), 'replace')
    useHistory().resetHistory()
  })

  afterEach(() => {
    app?.unmount()
    app = undefined
    useInlineTextEditing().stopEditing()
    useHistory().resetHistory()
    document.body.replaceChildren()
    window.history.replaceState(null, '', '/')
    parentPostMessage.mockReset()
    vi.restoreAllMocks()
  })

  it('listens before ready and unregisters on unmount', async () => {
    parentPostMessage.mockImplementationOnce(() => dispatch('getTemplate'))
    mountBridge()

    expect(parentPostMessage).toHaveBeenNthCalledWith(1, ready, origin)
    expect(await reply('getTemplate')).toEqual([
      expect.objectContaining({ ok: true, requestId: 'getTemplate' }),
      origin,
    ])

    app?.unmount()
    app = undefined
    dispatch('exportHtml')
    await nextTick()
    expect(parentPostMessage).toHaveBeenCalledTimes(2)
  })

  it('only accepts the configured origin, parent window and protocol version', async () => {
    mountBridge()
    dispatch('getTemplate', undefined, { origin: 'https://other.example' })
    dispatch('getTemplate', undefined, { origin: 'null' })
    dispatch('getTemplate', undefined, { source: window })
    dispatch('getTemplate', undefined, { envelope: { namespace: 'vite' } })
    dispatch('getTemplate', undefined, { envelope: { version: 2 } })
    dispatch('getTemplate', undefined, { envelope: { requestId: '' } })
    dispatch('getTemplate')

    await reply('getTemplate')
    expect(parentPostMessage).toHaveBeenCalledTimes(2)
  })

  it('uses the wildcard only for ready when the target origin is absent', async () => {
    mountBridge('?embed=1')
    expect(parentPostMessage).toHaveBeenCalledWith(ready, '*')
    dispatch('getTemplate', undefined, { origin: 'null' })
    dispatch('getTemplate', undefined, { origin: 'file://' })
    dispatch('getTemplate', undefined, { origin: 'https://parent.example/path' })
    dispatch('getTemplate', undefined, { origin: 'https://parent.example' })

    expect((await reply('getTemplate'))[1]).toBe('https://parent.example')
    expect(parentPostMessage).toHaveBeenCalledTimes(2)
  })

  it.each(['?embed=1&targetOrigin=', '?embed=1&targetOrigin=invalid', ''])(
    'does not connect for %j',
    async (search) => {
      mountBridge(search)
      dispatch('getTemplate')
      await nextTick()
      expect(parentPostMessage).not.toHaveBeenCalled()
    },
  )

  it('stays disconnected when the editor is opened as a top-level page', async () => {
    vi.spyOn(window, 'parent', 'get').mockReturnValue(window)
    const postSelf = vi.spyOn(window, 'postMessage')
    mountBridge()
    await nextTick()
    expect(postSelf).not.toHaveBeenCalled()
    expect(parentPostMessage).not.toHaveBeenCalled()
  })

  it('keeps focus, inline editing, canvas and history on an invalid load', async () => {
    const shadow = mountBridge()
    const activeAtom = startInlineEditing()
    const input = editPadding(shadow, '75')
    const before = installed.value

    dispatch('loadTemplate', { template: '{' })
    expect((await reply('loadTemplate'))[0]).toMatchObject({
      ok: false,
      error: { code: 'INVALID_TEMPLATE', issues: [expect.objectContaining({ path: '$' })] },
    })
    expect(installed.value).toBe(before)
    expect(general.padding).toEqual([10, 10, 10, 10])
    expect(shadow.activeElement).toBe(input)
    expect(useInlineTextEditing().editingAtomId.value).toBe(activeAtom)
    expect(useHistory().canUndo.value).toBe(false)
  })

  it('commits focused SpacingTool input in a nested shadow root before a single JSON snapshot', async () => {
    editPadding(mountBridge(), '75')
    dispatch('getTemplate', { title: 'Edited title' })

    const [result] = await reply('getTemplate')
    const { template: snapshot, json } = result.payload
    expect(result.ok).toBe(true)
    expect(snapshot).toEqual(JSON.parse(json))
    expect(snapshot.meta).toMatchObject({ title: 'Edited title', id: expect.any(String) })
    expect(snapshot.editor.general.padding).toEqual([75, 75, 75, 75])
    expect(parseTemplateExportJson(json).issues).toEqual([])
    expect(useHistory().canUndo.value).toBe(true)

    dispatch('loadTemplate', { template: snapshot })
    expect((await reply('loadTemplate'))[0].ok).toBe(true)
    expect(installed.value[0]!.block.id).not.toBe(snapshot.canvas.components[0].block.id)
    expect(useHistory().canUndo.value).toBe(false)
  })

  it('commits focused SpacingTool input before exporting HTML', async () => {
    editPadding(mountBridge(), '35')
    dispatch('exportHtml')
    const [result] = await reply('exportHtml')
    expect(result.ok).toBe(true)
    expect(general.padding).toEqual([35, 35, 35, 35])
    expect(result.payload.html).toMatch(/padding:\s*35px 35px 35px 35px/)
    expect(result.payload.html).toBe(useTemplateIO().exportTemplateHtml())
  })

  it('commits old input and closes the inspector before replace, then resets history', async () => {
    const inspectorTemplates: Array<string | undefined> = []
    const shadow = mountBridge(embedSearch, () => {
      inspectorTemplates.push(installed.value[0]?.block.label)
    })
    startInlineEditing()
    editPadding(shadow, '75')
    const seen: Array<[string, number]> = []
    const stop = watch(
      () => general.padding[0],
      (padding) => {
        seen.push([installed.value[0]!.block.label, padding])
      },
      { flush: 'sync' },
    )

    try {
      dispatch('loadTemplate', { template: JSON.stringify(template('Email B', 20)) })
      expect((await reply('loadTemplate'))[0].ok).toBe(true)
      expect(seen).toEqual([
        ['Email A', 75],
        ['Email B', 20],
      ])
      expect(inspectorTemplates).toEqual(['Email A'])
      expect(useInlineTextEditing().editingAtomId.value).toBeUndefined()
      expect(useSelection().selectedAtomId.value).toBeUndefined()
      expect(useHistory().undo()).toBe(false)
    }
    finally {
      stop()
    }
  })

  it('keeps the active template while a canvas item is being dragged', async () => {
    const shadow = mountBridge()
    const input = editPadding(shadow, '75')
    const originalDrag = Sortable.dragged
    try {
      Sortable.dragged = document.createElement('div')
      dispatch('loadTemplate', { template: template('Email B', 20) })

      expect((await reply('loadTemplate'))[0]).toMatchObject({
        ok: false,
        error: { code: 'INVALID_REQUEST', message: expect.stringContaining('Finish dragging') },
      })
      expect(installed.value[0]?.block.label).toBe('Email A')
      expect(shadow.activeElement).toBe(input)
      expect(useHistory().canUndo.value).toBe(false)
    }
    finally {
      Sortable.dragged = originalDrag
    }

    dispatch(
      'loadTemplate',
      { template: template('Email B', 20) },
      { envelope: { requestId: 'retry' } },
    )
    expect((await reply('loadTemplate', 'retry'))[0].ok).toBe(true)
    expect(installed.value[0]?.block.label).toBe('Email B')
  })

  it('ends a numeric scrub before cloning new data and leaves no pointer capture on replace', async () => {
    const shadow = mountBridge()
    const scrubber = shadow.querySelector<HTMLElement>('[title="Drag to adjust Padding"]')!
    const releasePointerCapture = vi.fn()
    Object.assign(scrubber, {
      setPointerCapture: vi.fn(),
      hasPointerCapture: () => true,
      releasePointerCapture,
    })
    scrubber.dispatchEvent(pointerEvent('pointerdown', 0))
    scrubber.dispatchEvent(pointerEvent('pointermove', 20))
    expect(document.documentElement.style.cursor).toBe('ew-resize')

    dispatch('loadTemplate', { template: template('Email B', 20) })
    expect((await reply('loadTemplate'))[0].ok).toBe(true)
    expect(releasePointerCapture).toHaveBeenCalledWith(1)
    expect(document.documentElement.style.cursor).toBe('')
    expect(general.padding).toEqual([20, 20, 20, 20])
    expect(useHistory().canUndo.value).toBe(false)
  })

  it('applies the same UTF-8 byte limit to a template object and JSON string', async () => {
    mountBridge()
    const value = template('Oversized')
    value.editor.general.previewText = 'é'.repeat(TEMPLATE_MAX_JSON_BYTES / 2)
    const raw = JSON.stringify(value)
    expect(raw.length).toBeLessThan(TEMPLATE_MAX_JSON_BYTES)
    dispatch('loadTemplate', { template: value })
    dispatch('loadTemplate', { template: raw }, { envelope: { requestId: 'raw' } })

    const [objectResult] = await reply('loadTemplate')
    const [rawResult] = await reply('loadTemplate', 'raw')
    expect(rawResult.error).toEqual(objectResult.error)
    expect(objectResult.error).toMatchObject({
      code: 'INVALID_TEMPLATE',
      issues: [{ path: '$', message: expect.stringContaining('JSON is too large') }],
    })
    expect(installed.value[0]?.block.label).toBe('Email A')
  })

  it('rejects incompatible non-JSON object values as malformed requests', async () => {
    mountBridge()
    const value = template('Invalid object')
    dispatch('loadTemplate', { template: { ...value, dropped: undefined } })
    const circular = { ...value, circular: {} }
    circular.circular = circular
    dispatch('loadTemplate', { template: circular }, { envelope: { requestId: 'circular' } })
    dispatch(
      'loadTemplate',
      {
        template: { ...value, extra: [undefined] },
      },
      { envelope: { requestId: 'array' } },
    )

    const [dropped] = await reply('loadTemplate')
    const [cyclic] = await reply('loadTemplate', 'circular')
    const [array] = await reply('loadTemplate', 'array')
    expect(dropped.error).toMatchObject({
      code: 'INVALID_TEMPLATE',
      issues: [{ path: '$.dropped', message: expect.any(String) }],
    })
    expect(cyclic.error.code).toBe('INVALID_REQUEST')
    expect(array.error.code).toBe('INVALID_REQUEST')
    expect(installed.value[0]?.block.label).toBe('Email A')
  })

  it('does not send a snapshot that would fail template validation on reload', async () => {
    mountBridge()
    installed.value = Array.from({ length: 201 }, () => installed.value[0]!)
    dispatch('getTemplate')

    expect((await reply('getTemplate'))[0]).toMatchObject({
      ok: false,
      error: { code: 'INVALID_TEMPLATE', issues: expect.any(Array) },
    })
  })

  it('finishes async commands in the order received', async () => {
    editPadding(mountBridge(), '75')
    dispatch('getTemplate')
    dispatch('loadTemplate', { template: template('Email B', 20) })
    dispatch('getTemplate', undefined, { envelope: { requestId: 'after-load' } })

    await reply('getTemplate', 'after-load')
    expect(parentPostMessage.mock.calls.map(([data]) => data.requestId)).toEqual([
      undefined,
      'getTemplate',
      'loadTemplate',
      'after-load',
    ])
    expect(parentPostMessage.mock.calls[1]![0].payload.template.editor.general.padding[0]).toBe(75)
    expect(parentPostMessage.mock.calls[3]![0].payload.template.editor.general.padding[0]).toBe(20)
  })
})
