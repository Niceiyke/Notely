import { describe, it, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { AUTOSAVE_V2_KEY, loadAutosave, saveAutosave } from '../src/lib/autosave.ts'

type Store = Record<string, string>

function installMemoryStorage(preset: Store = {}): Store {
  const store: Store = { ...preset }
  const storeApi = {
    getItem: (key: string) => (key in store ? store[key] : null),
    setItem: (key: string, value: string) => { store[key] = value },
    removeItem: (key: string) => { delete store[key] },
    clear: () => { for (const key of Object.keys(store)) delete store[key] },
  }
  Reflect.set(globalThis, 'localStorage', storeApi)
  return store
}

describe('autosave v2', () => {
  beforeEach(() => { installMemoryStorage() })

  it('persists tabs and active tab under the v2 key', () => {
    const tabs = [
      { id: 1, name: 'a.txt', content: 'hello', dirty: true },
      { id: 2, name: 'b.txt', content: 'world', dirty: false },
    ]
    saveAutosave(tabs, 2)
    const raw = Reflect.get(globalThis, 'localStorage').getItem(AUTOSAVE_V2_KEY)
    assert.ok(raw && raw.includes('hello'))
    const loaded = loadAutosave()
    assert.equal(loaded.migratedFromV1, false)
    assert.equal(loaded.tabs?.length, 2)
    assert.equal(loaded.activeId, 2)
    assert.equal(loaded.tabs?.[0].content, 'hello')
  })

  it('migrates v1 notely-autosave payloads and preserves prior work', () => {
    const v1Tabs = [{ id: 7, name: 'legacy.txt', content: 'prior work', dirty: true }]
    installMemoryStorage({ 'notely-autosave': JSON.stringify(v1Tabs), 'notely-active-tab': '7' })
    const loaded = loadAutosave()
    assert.equal(loaded.migratedFromV1, true)
    assert.equal(loaded.tabs?.length, 1)
    assert.equal(loaded.tabs?.[0].content, 'prior work')
    assert.equal(loaded.activeId, 7)
    const raw = Reflect.get(globalThis, 'localStorage').getItem(AUTOSAVE_V2_KEY)
    assert.ok(raw && raw.includes('prior work'))
  })

  it('returns null when nothing is stored', () => {
    installMemoryStorage()
    const loaded = loadAutosave()
    assert.equal(loaded.tabs, null)
    assert.equal(loaded.activeId, null)
  })
})
