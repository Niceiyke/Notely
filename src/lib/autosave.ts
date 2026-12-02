export type PersistedTab = {
  id: number
  name: string
  content: string
  dirty: boolean
  path?: string
  cloudId?: string
  cloudUpdatedAt?: string | null
  cloudVersion?: number | null
}

export type AutosaveV2 = {
  version: 2
  tabs: PersistedTab[]
  activeId: number
  savedAt: string
}

export const AUTOSAVE_V2_KEY = 'notely-autosave-v2'
const V1_TABS_KEY = 'notely-autosave'
const V1_ACTIVE_KEY = 'notely-active-tab'

function isValidTabs(value: unknown): value is PersistedTab[] {
  return (
    Array.isArray(value) &&
    value.length > 0 &&
    value.every(
      (tab) =>
        typeof tab === 'object' &&
        tab !== null &&
        typeof (tab as PersistedTab).id === 'number' &&
        typeof (tab as PersistedTab).name === 'string' &&
        typeof (tab as PersistedTab).content === 'string',
    )
  )
}

function normalizeTabs(tabs: PersistedTab[]): PersistedTab[] {
  return tabs.map((tab) => ({
    id: tab.id,
    name: tab.name,
    content: tab.content,
    dirty: Boolean(tab.dirty),
    ...(tab.path ? { path: tab.path } : {}),
    ...(tab.cloudId ? { cloudId: tab.cloudId } : {}),
    ...(tab.cloudUpdatedAt ? { cloudUpdatedAt: tab.cloudUpdatedAt } : {}),
    ...(typeof tab.cloudVersion === 'number' ? { cloudVersion: tab.cloudVersion } : {}),
  }))
}

export function loadAutosave(): {
  tabs: PersistedTab[] | null
  activeId: number | null
  migratedFromV1: boolean
} {
  // Prefer v2.
  try {
    const raw = localStorage.getItem(AUTOSAVE_V2_KEY)
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<AutosaveV2>
      if (parsed && parsed.version === 2 && isValidTabs(parsed.tabs)) {
        const tabs = normalizeTabs(parsed.tabs)
        const activeId = typeof parsed.activeId === 'number' ? parsed.activeId : null
        const validActive = activeId !== null && tabs.some((t) => t.id === activeId) ? activeId : tabs[0].id
        return { tabs, activeId: validActive, migratedFromV1: false }
      }
    }
  } catch {
    // Fall through to v1 migration.
  }

  // Migrate v1: raw tabs array in notely-autosave + numeric id in notely-active-tab.
  try {
    const saved = localStorage.getItem(V1_TABS_KEY)
    if (saved) {
      const restored = JSON.parse(saved) as unknown
      if (isValidTabs(restored)) {
        const tabs = normalizeTabs(restored)
        let activeId: number | null = null
        try {
          const rawActive = localStorage.getItem(V1_ACTIVE_KEY)
          const parsed = rawActive !== null ? Number(rawActive) : NaN
          if (Number.isFinite(parsed) && tabs.some((t) => t.id === parsed)) activeId = parsed
        } catch {
          activeId = null
        }
        if (activeId === null) activeId = tabs[0].id
        // Persist migrated snapshot as v2 so the legacy keys are superseded.
        try {
          saveAutosave(tabs, activeId)
        } catch {
          // Ignore persistence failures during migration.
        }
        return { tabs, activeId, migratedFromV1: true }
      }
    }
  } catch {
    // Ignore invalid saved data.
  }

  return { tabs: null, activeId: null, migratedFromV1: false }
}

export function saveAutosave(tabs: PersistedTab[], activeId: number): void {
  const payload: AutosaveV2 = {
    version: 2,
    tabs: normalizeTabs(tabs),
    activeId,
    savedAt: new Date().toISOString(),
  }
  localStorage.setItem(AUTOSAVE_V2_KEY, JSON.stringify(payload))
}
