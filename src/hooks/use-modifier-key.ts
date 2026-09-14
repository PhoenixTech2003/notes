import { useSyncExternalStore } from "react"

const subscribe = () => () => {}

/** "⌘" on Apple devices and "Ctrl" elsewhere, for shortcut hints. */
export function useModifierKey() {
  return useSyncExternalStore(
    subscribe,
    () => (/Mac|iPhone|iPad/.test(navigator.userAgent) ? "⌘" : "Ctrl"),
    () => "Ctrl"
  )
}
