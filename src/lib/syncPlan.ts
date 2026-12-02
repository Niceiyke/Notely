import type { CloudDocument } from './supabase'

/** Local tab snapshot relevant to cloud sync. */
export type SyncTab = {
  id: number
  name: string
  content: string
  cloudId?: string
  /** Last cloud updated_at this client has seen for the document. Absent = never synced. */
  cloudUpdatedAt?: string | null
  /** Last cloud version this client has seen. Absent = never synced / legacy row. */
  cloudVersion?: number | null
}

export type SyncConflict = {
  cloudId: string
  tabId: number | null
  name: string
  localContent: string
  cloudContent: string
  localUpdatedAt: string | null
  cloudUpdatedAt: string
  cloudVersion: number | null
}

export type ConflictChoice = 'mine' | 'cloud' | 'both'

export type SyncPlan = {
  /** Tombstoned cloud rows with no live local tab -> remove/close locally on pull. */
  inboundDeletes: CloudDocument[]
  /** Cloud rows newer than local base with divergent content -> need user choice. */
  conflicts: SyncConflict[]
  /** Local tabs safe to upsert (new docs, unchanged-base docs, unchanged cloud docs). */
  upserts: SyncTab[]
  /** Cloud rows newer than base but identical content -> adopt cloud metadata, no prompt. */
  fastForwards: CloudDocument[]
}

/**
 * Compare local tabs against freshly pulled cloud rows and classify the sync.
 *
 * Rules (no I/O; pure and unit-tested):
 * - Cloud rows with deleted_at set are tombstones. When no live local tab maps
 *   to them, they are inbound deletes (close/remove locally, never resurrect).
 * - A cloud row is "divergent" when its updated_at differs from the tab's
 *   known base (cloudUpdatedAt) AND its content differs from local content.
 *   Version mismatch alone (same content) is a fast-forward, not a conflict.
 * - Tabs with no cloudId (never synced) are always safe upserts.
 * - Unknown cloud rows (no local tab) are not auto-upserted here; the caller
 *   surfaces them via the document list for explicit open.
 */
export function planSync(localTabs: SyncTab[], cloudDocs: CloudDocument[]): SyncPlan {
  const byCloudId = new Map(cloudDocs.map((doc) => [doc.id, doc]))
  const inboundDeletes: CloudDocument[] = []
  const conflicts: SyncConflict[] = []
  const upserts: SyncTab[] = []
  const fastForwards: CloudDocument[] = []

  for (const doc of cloudDocs) {
    if (doc.deleted_at) {
      const local = localTabs.find((tab) => tab.cloudId === doc.id)
      // A tombstone with no live local tab (or a tab already closed) is an
      // inbound delete. If the tab is still open locally with unsaved edits,
      // treat it as a conflict so the user decides instead of silent close.
      if (!local) {
        inboundDeletes.push(doc)
      } else if (local.content !== doc.content && local.cloudUpdatedAt !== doc.updated_at) {
        conflicts.push({
          cloudId: doc.id,
          tabId: local.id,
          name: local.name,
          localContent: local.content,
          cloudContent: doc.content,
          localUpdatedAt: local.cloudUpdatedAt ?? null,
          cloudUpdatedAt: doc.updated_at,
          cloudVersion: doc.version ?? null,
        })
      } else {
        inboundDeletes.push(doc)
      }
    }
  }

  for (const tab of localTabs) {
    if (!tab.cloudId) {
      upserts.push(tab)
      continue
    }
    const cloud = byCloudId.get(tab.cloudId)
    if (!cloud) {
      // Cloud row missing entirely (hard-deleted legacy row): safe to recreate.
      upserts.push(tab)
      continue
    }
    if (cloud.deleted_at) continue // handled above (inbound delete or conflict)
    const base = tab.cloudUpdatedAt ?? null
    const contentSame = cloud.content === tab.content
    const updatedSame = base !== null && cloud.updated_at === base
    if (updatedSame || contentSame) {
      if (!updatedSame && contentSame && base !== null) fastForwards.push(cloud)
      upserts.push(tab)
      continue
    }
    // updated_at differs from base and content differs -> divergent: prompt.
    if (base === null) {
      // Never synced locally but a cloud row exists with different content:
      // only a conflict when contents actually differ.
      if (!contentSame) {
        conflicts.push({
          cloudId: cloud.id,
          tabId: tab.id,
          name: tab.name,
          localContent: tab.content,
          cloudContent: cloud.content,
          localUpdatedAt: null,
          cloudUpdatedAt: cloud.updated_at,
          cloudVersion: cloud.version ?? null,
        })
        continue
      }
      upserts.push(tab)
      continue
    }
    conflicts.push({
      cloudId: cloud.id,
      tabId: tab.id,
      name: tab.name,
      localContent: tab.content,
      cloudContent: cloud.content,
      localUpdatedAt: base,
      cloudUpdatedAt: cloud.updated_at,
      cloudVersion: cloud.version ?? null,
    })
  }

  return { inboundDeletes, conflicts, upserts, fastForwards }
}

/** Apply a conflict choice to tab content (pure helper for UI + tests). */
export function resolveConflictChoice(conflict: SyncConflict, choice: ConflictChoice): string {
  if (choice === 'cloud') return conflict.cloudContent
  if (choice === 'both') return `${conflict.localContent}\n\n--- Cloud version (${conflict.cloudUpdatedAt}) ---\n${conflict.cloudContent}`
  return conflict.localContent
}
