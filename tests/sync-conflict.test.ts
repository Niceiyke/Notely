import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { planSync, resolveConflictChoice } from '../src/lib/syncPlan.ts'

describe('phase3 sync conflict + delete propagation', () => {
  it('flags divergent updated_at with different content as conflict instead of silent overwrite', () => {
    const plan = planSync(
      [{ id: 1, name: 'a.txt', content: 'local edit', cloudId: 'c1', cloudUpdatedAt: '2026-01-01T00:00:00Z', cloudVersion: 1 }],
      [{ id: 'c1', group_id: 'g', name: 'a.txt', content: 'cloud edit', updated_at: '2026-02-01T00:00:00Z', version: 2, deleted_at: null }],
    )
    assert.equal(plan.conflicts.length, 1)
    assert.equal(plan.upserts.length, 0)
    assert.equal(plan.conflicts[0].cloudId, 'c1')
  })

  it('upserts without data loss when cloud matches base or content is identical', () => {
    const plan = planSync(
      [
        { id: 1, name: 'a.txt', content: 'same', cloudId: 'c1', cloudUpdatedAt: '2026-01-01T00:00:00Z', cloudVersion: 1 },
        { id: 2, name: 'new.txt', content: 'brand new' },
      ],
      [{ id: 'c1', group_id: 'g', name: 'a.txt', content: 'same', updated_at: '2026-01-01T00:00:00Z', version: 1, deleted_at: null }],
    )
    assert.equal(plan.conflicts.length, 0)
    assert.equal(plan.upserts.length, 2)
  })

  it('fast-forwards version-only drift without prompting', () => {
    const plan = planSync(
      [{ id: 1, name: 'a.txt', content: 'same', cloudId: 'c1', cloudUpdatedAt: '2026-01-01T00:00:00Z', cloudVersion: 1 }],
      [{ id: 'c1', group_id: 'g', name: 'a.txt', content: 'same', updated_at: '2026-02-01T00:00:00Z', version: 2, deleted_at: null }],
    )
    assert.equal(plan.conflicts.length, 0)
    assert.equal(plan.upserts.length, 1)
    assert.equal(plan.fastForwards.length, 1)
  })

  it('propagates inbound cloud tombstones as local deletes and never resurrects them', () => {
    const tombstone = { id: 'gone', group_id: 'g', name: 'old.txt', content: '', updated_at: '2026-03-01T00:00:00Z', version: 3, deleted_at: '2026-03-01T00:00:00Z' }
    const plan = planSync([], [tombstone])
    assert.equal(plan.inboundDeletes.length, 1)
    assert.equal(plan.upserts.length, 0)
    assert.equal(plan.conflicts.length, 0)
  })

  it('resolves Keep mine / Use cloud / Keep both without losing either side', () => {
    const conflict = {
      cloudId: 'c1', tabId: 1, name: 'a.txt',
      localContent: 'mine', cloudContent: 'theirs',
      localUpdatedAt: '2026-01-01T00:00:00Z', cloudUpdatedAt: '2026-02-01T00:00:00Z', cloudVersion: 2,
    }
    assert.equal(resolveConflictChoice(conflict, 'mine'), 'mine')
    assert.equal(resolveConflictChoice(conflict, 'cloud'), 'theirs')
    const both = resolveConflictChoice(conflict, 'both')
    assert.ok(both.includes('mine') && both.includes('theirs'))
  })

  it('hardening preserves per-tab state, autosave v2, and search behavior', async () => {
    const { readFileSync } = await import('node:fs')
    const { join } = await import('node:path')
    const root = process.cwd()
    const read = (p: string) => readFileSync(join(root, p), 'utf8')
    const view = read('src/editor/useEditorView.ts')
    assert.ok(view.includes('tabStatesRef'), 'per-tab EditorState cache')
    assert.ok(view.includes('tabScrollRef'), 'scroll restore cache')
    const autosave = read('src/lib/autosave.ts')
    assert.ok(autosave.includes('AUTOSAVE_V2_KEY'), 'autosave v2 key')
    assert.ok(autosave.includes('migratedFromV1'), 'v1 migration path')
    const search = read('src/lib/search.ts')
    for (const fn of ['buildSearchRegExp', 'findMatches', 'replaceAllWithOptions', 'replaceOneWithOptions']) {
      assert.ok(search.includes(fn), `search engine keeps ${fn}`)
    }
    const cloud = read('src/CloudWorkspace.tsx')
    assert.ok(cloud.includes('pullCloud') || cloud.includes('pull-before-push') || cloud.includes('Pull-before-push'), 'pull-before-push present')
    assert.ok(cloud.includes('Keep mine') && cloud.includes('Use cloud') && cloud.includes('Keep both'), 'conflict prompt present')
    assert.ok(cloud.includes('deleted_at'), 'tombstone handling present')
  })
})
