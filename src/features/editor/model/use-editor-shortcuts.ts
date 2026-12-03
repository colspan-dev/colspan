import { useEventListener } from '@vueuse/core'
import { useHistory } from './use-history'

function isTextInputElement(target: EventTarget) {
  return (
    target instanceof HTMLElement
    && (target.isContentEditable || target.matches('input, textarea, select'))
  )
}

export function useEditorShortcuts() {
  const { canUndo, canRedo, undo, redo } = useHistory()

  useEventListener(
    'keydown',
    (event) => {
      if (
        event.defaultPrevented
        || event.isComposing
        || event.altKey
        || !(event.metaKey || event.ctrlKey)
      ) {
        return
      }
      if (event.key.toLowerCase() !== 'z' || event.composedPath().some(isTextInputElement))
        return

      if (event.shiftKey ? canRedo.value : canUndo.value) {
        event.preventDefault()
        if (event.shiftKey)
          redo()
        else undo()
      }
    },
    { passive: false },
  )
}
