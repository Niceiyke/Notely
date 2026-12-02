import { describe, it, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { AUTOSAVE_V2_KEY, loadAutosave } from '../src/lib/autosave.ts'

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

function v2Payload(tabs: unknown, activeId: unknown): string {
  return JSON.stringify({ version: 2, tabs, activeId, savedAt: '2026-01-01T00:00:00.000Z' })
}

describe('autosave restore validation', () => {
  beforeEach(() => { installMemoryStorage() })

  it('repairs a stale v2 activeId to the first restored tab', () => {
    installMemoryStorage({
      [AUTOSAVE_V2_KEY]: v2Payload(
        [
          { id: 10, name: 'a.txt', content: 'alpha', dirty: false },
          { id: 20, name: 'b.txt', content: 'beta', dirty: false },
        ],
        999,
      ),
    })
    const loaded = loadAutosave()
    assert.equal(loaded.migratedFromV1, false)
    assert.equal(loaded.tabs?.length, 2)
    assert.equal(loaded.activeId, 10)
  })

  it('normalizes dirty flags and preserves cloud sync metadata', () => {
    installMemoryStorage({
      [AUTOSAVE_V2_KEY]: v2Payload(
        [
          {
            id: 1,
            name: 'a.txt',
            content: 'hello',
            dirty: 'yes',
            path: '/tmp/a.txt',
            cloudId: 'cloud-1',
            cloudUpdatedAt: '2026-01-01T00:00:00.000Z',
            cloudVersion: 3,
            unknownField: 'discard me',
          },
          { id: 2, name: 'b.txt', content: 'world', dirty: 0 },
        ],
        1,
      ),
    })
    const loaded = loadAutosave()
    assert.deepEqual(loaded.tabs, [
      {
        id: 1,
        name: 'a.txt',
        content: 'hello',
        dirty: true,
        path: '/tmp/a.txt',
        cloudId: 'cloud-1',
        cloudUpdatedAt: '2026-01-01T00:00:00.000Z',
        cloudVersion: 3,
      },
      { id: 2, name: 'b.txt', content: 'world', dirty: false },
    ])
  })

  it('ignores corrupted v2 JSON and migrates valid v1 data', () => {
    installMemoryStorage({
      [AUTOSAVE_V2_KEY]: '{not valid json',
      'notely-autosave': JSON.stringify([
        { id: 7, name: 'legacy.txt', content: 'prior work', dirty: true },
      ]),
      'notely-active-tab': '7',
    })
    const loaded = loadAutosave()
    assert.equal(loaded.migratedFromV1, true)
    assert.equal(loaded.activeId, 7)
    assert.equal(loaded.tabs?.[0].content, 'prior work')
    assert.ok(Reflect.get(globalThis, 'localStorage').getItem(AUTOSAVE_V2_KEY)?.includes('prior work'))
  })

  it('refuses structurally invalid v2 tabs instead of restoring partial documents', () => {
    installMemoryStorage({
      [AUTOSAVE_V2_KEY]: v2Payload([{ id: 1, name: 'broken.txt' }], 1),
    })
    const loaded = loadAutosave()
    assert.equal(loaded.tabs, null)
    assert.equal(loaded.activeId, null)
    assert.equal(loaded.migratedFromV1, false)
  })
})
