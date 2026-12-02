import { useEffect, useState } from 'react'
import { loadAutosave, saveAutosave } from '../lib/autosave'
import { STARTER, type DocumentTab } from '../editor/document'

export function useTabs() {
  const [tabs, setTabs] = useState<DocumentTab[]>(() => {
    try {
      const restored = loadAutosave()
      if (restored.tabs && restored.tabs.length > 0) return restored.tabs
    } catch {
      /* Ignore invalid saved data and use the welcome document. */
    }
    return [{ id: 1, name: 'Welcome.txt', content: STARTER, dirty: false }]
  })
  const [activeId, setActiveId] = useState(() => {
    try {
      const restored = loadAutosave()
      if (restored.activeId !== null) return restored.activeId
      if (restored.tabs && restored.tabs.length > 0) return restored.tabs[0].id
    } catch {
      /* fall through to welcome document */
    }
    return 1
  })

  // Keep a versioned recovery copy in the browser so a refresh does not lose work.
  // V1 payloads (notely-autosave + notely-active-tab) are migrated by loadAutosave.
  useEffect(() => {
    const timer = window.setTimeout(() => {
      try {
        saveAutosave(tabs, activeId)
      } catch {
        /* Ignore storage failures (private mode, quota). */
      }
    }, 800)
    return () => window.clearTimeout(timer)
  }, [tabs, activeId])

  useEffect(() => {
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      if (tabs.some((tab) => tab.dirty)) {
        event.preventDefault()
        event.returnValue = ''
      }
    }
    window.addEventListener('beforeunload', onBeforeUnload)
    return () => window.removeEventListener('beforeunload', onBeforeUnload)
  }, [tabs])

  return { tabs, setTabs, activeId, setActiveId }
}
