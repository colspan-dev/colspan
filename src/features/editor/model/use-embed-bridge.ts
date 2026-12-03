import type { TemplateValidationIssue } from '@/entities/template'
import Sortable from 'sortablejs'
import { nextTick, onBeforeUnmount, onMounted } from 'vue'
import { parseTemplateExportJson, parseTemplateExportPayload } from '@/entities/template'
import { getEmbedConfig, parseHttpOrigin } from './embed-config'
import { FINISH_NUMBER_SCRUB_EVENT } from './finish-number-scrub'
import { useHistory } from './use-history'
import { useTemplateIO } from './use-template-io'

const protocol = { namespace: 'colspan-embed', version: 1 } as const
const invalidRequest = {
  ok: false,
  error: { code: 'INVALID_REQUEST', message: 'Invalid command payload' },
} as const

function invalidTemplate(issues: TemplateValidationIssue[]) {
  return {
    ok: false,
    error: { code: 'INVALID_TEMPLATE', message: 'Template validation failed', issues },
  } as const
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function serializeTemplateObject(template: Record<string, unknown>) {
  let hasUndefinedProperties = false
  const raw = JSON.stringify(
    template,
    function (this: Record<string, unknown>, key, value: unknown) {
      // Read the original value so toJSON cannot silently substitute a different value.
      const original = this[key]
      if (original === undefined && !Array.isArray(this)) {
        hasUndefinedProperties = true
        return undefined
      }
      if (original === null || typeof original === 'boolean' || typeof original === 'string')
        return value
      if (typeof original === 'number' && Number.isFinite(original))
        return value
      if (
        Array.isArray(original)
        && original === value
        && Object.keys(original).length === original.length
      ) {
        return value
      }
      if (isObject(original) && original === value) {
        const prototype = Object.getPrototypeOf(original)
        if (prototype === Object.prototype || prototype === null)
          return value
      }

      throw new TypeError('Template contains a non-JSON value')
    },
  )
  return { raw, hasUndefinedProperties }
}

function blurActiveElement() {
  let active = document.activeElement
  while (active?.shadowRoot?.activeElement) active = active.shadowRoot.activeElement

  if (active instanceof HTMLElement)
    active.blur()
}

export function useEmbedBridge(stopEditing: () => void, resetInspector: () => void) {
  const { bridgeEnabled, targetOrigin } = getEmbedConfig()
  if (!bridgeEnabled || window.parent === window)
    return

  const parent = window.parent
  const { applyImportedTemplate, exportTemplate, exportTemplateHtml } = useTemplateIO()
  const { flushPendingSnapshot, resetHistory } = useHistory()
  let connected = false
  let pending = Promise.resolve()

  async function finishActiveInput() {
    blurActiveElement()
    document.dispatchEvent(new Event(FINISH_NUMBER_SCRUB_EVENT))
    stopEditing()
    await nextTick()
    return connected
  }

  async function handleCommand(type: string, payload: unknown) {
    switch (type) {
      case 'loadTemplate': {
        if (!isObject(payload))
          return invalidRequest

        let raw: string
        if (typeof payload.template === 'string') {
          raw = payload.template
        }
        else if (isObject(payload.template)) {
          let serialized: ReturnType<typeof serializeTemplateObject>
          try {
            serialized = serializeTemplateObject(payload.template)
          }
          catch {
            return invalidRequest
          }

          raw = serialized.raw
          if (serialized.hasUndefinedProperties) {
            // Validate omitted optional fields against the original shape.
            const { issues } = parseTemplateExportPayload(payload.template, { raw })
            if (issues.length)
              return invalidTemplate(issues)
          }
        }
        else {
          return invalidRequest
        }

        const result = parseTemplateExportJson(raw)
        if (!result.payload)
          return invalidTemplate(result.issues)

        if (Sortable.dragged) {
          return {
            ok: false,
            error: {
              code: 'INVALID_REQUEST',
              message: 'Finish dragging the canvas item and try loading the template again',
            },
          }
        }

        if (!(await finishActiveInput()))
          break

        resetInspector()
        await nextTick()
        if (!connected)
          break

        applyImportedTemplate(result.payload, 'replace')
        resetHistory()
        return { ok: true, payload: {} }
      }

      case 'getTemplate': {
        if (
          payload !== undefined
          && (!isObject(payload) || (payload.title !== undefined && typeof payload.title !== 'string'))
        ) {
          return invalidRequest
        }

        const title
          = isObject(payload) && typeof payload.title === 'string' ? payload.title : undefined
        if (await finishActiveInput()) {
          flushPendingSnapshot()
          const template = exportTemplate(title)
          const json = JSON.stringify(template, null, 2)
          const result = parseTemplateExportJson(json)
          if (!result.payload)
            return invalidTemplate(result.issues)

          return { ok: true, payload: { template, json } }
        }
        break
      }

      case 'exportHtml':
        if (payload !== undefined)
          return invalidRequest

        if (await finishActiveInput()) {
          flushPendingSnapshot()
          return { ok: true, payload: { html: exportTemplateHtml() } }
        }
        break

      default:
        return { ok: false, error: { code: 'UNKNOWN_COMMAND', message: 'Unknown command' } }
    }
  }

  function onMessage(event: MessageEvent<unknown>) {
    if (
      event.source !== parent
      || parseHttpOrigin(event.origin) !== event.origin
      || (targetOrigin !== null && event.origin !== targetOrigin)
    ) {
      return
    }

    if (!isObject(event.data))
      return

    const { namespace, version, type, requestId, payload } = event.data
    if (
      namespace !== protocol.namespace
      || version !== protocol.version
      || typeof type !== 'string'
      || !type
      || typeof requestId !== 'string'
      || !requestId.trim()
    ) {
      return
    }

    pending = pending
      .then(async () => {
        if (!connected)
          return

        const result = await handleCommand(type, payload).catch(() => ({
          ok: false,
          error: { code: 'INTERNAL_ERROR', message: 'Command failed' },
        }))
        if (connected && result) {
          parent.postMessage(
            { ...protocol, type: `${type}:result`, requestId, ...result },
            targetOrigin ?? event.origin,
          )
        }
      })
      .catch(() => {
        // The parent window may go away before a response can be delivered.
      })
  }

  onMounted(() => {
    connected = true
    window.addEventListener('message', onMessage)
    parent.postMessage({ ...protocol, type: 'ready' }, targetOrigin ?? '*')
  })

  onBeforeUnmount(() => {
    connected = false
    window.removeEventListener('message', onMessage)
  })
}
