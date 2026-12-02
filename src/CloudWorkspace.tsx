import { useEffect, useState } from 'react'
import { LogIn, LogOut, Cloud, Plus, RefreshCw, Trash2 } from 'lucide-react'
import {
  supabase,
  supabaseConfigured,
  CLOUD_DOCUMENT_COLUMNS,
  type CloudDocument,
  type CloudGroup,
} from './lib/supabase'
import { planSync, resolveConflictChoice, type ConflictChoice, type SyncConflict } from './lib/syncPlan'
import type { User } from '@supabase/supabase-js'

type Tab = {
  id: number
  name: string
  content: string
  dirty: boolean
  cloudId?: string
  cloudUpdatedAt?: string | null
  cloudVersion?: number | null
}
type Props = {
  tabs: Tab[]
  onOpen: (document: CloudDocument) => void
  onSetCloudId: (tabId: number, cloudId: string) => void
  onSyncMeta: (tabId: number, updatedAt: string, version: number | null) => void
  onCloseTabs: (tabIds: number[]) => void
  onApplyContent: (tabId: number, content: string) => void
  onDeleteTab: (tabId: number) => void
}

export default function CloudWorkspace({ tabs, onOpen, onSetCloudId, onSyncMeta, onCloseTabs, onApplyContent, onDeleteTab }: Props) {
  const [user, setUser] = useState<User | null>(null)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [groups, setGroups] = useState<CloudGroup[]>([])
  const [groupId, setGroupId] = useState('')
  const [documents, setDocuments] = useState<CloudDocument[]>([])
  const [newGroup, setNewGroup] = useState('')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [conflicts, setConflicts] = useState<SyncConflict[]>([])

  useEffect(() => {
    if (!supabase) return
    void supabase.auth.getSession().then(({ data }) => setUser(data.session?.user ?? null))
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => setUser(session?.user ?? null))
    return () => subscription.unsubscribe()
  }, [])

  const loadGroups = async () => {
    if (!supabase || !user) return
    const { data, error } = await supabase.from('notely_groups').select('id,name,updated_at').order('updated_at', { ascending: false })
    if (error) throw error
    const list = data as CloudGroup[]
    setGroups(list)
    const selected = list.some(group => group.id === groupId) ? groupId : list[0]?.id ?? ''
    setGroupId(selected)
    if (selected) await loadDocuments(selected)
    else setDocuments([])
  }
  const loadDocuments = async (id: string) => {
    if (!supabase) return
    const { data, error } = await supabase.from('notely_documents').select(CLOUD_DOCUMENT_COLUMNS).eq('group_id', id).order('updated_at', { ascending: false })
    if (error) throw error
    setDocuments((data as CloudDocument[]).filter((doc) => !doc.deleted_at))
  }
  useEffect(() => { if (user) void loadGroups().catch(error => setMessage(error.message)) }, [user])

  const signIn = async (create: boolean) => {
    if (!supabase) return
    setBusy(true); setMessage('')
    const result = create
      ? await supabase.auth.signUp({ email, password })
      : await supabase.auth.signInWithPassword({ email, password })
    setBusy(false)
    setMessage(result.error?.message ?? (create ? 'Check your email to confirm your account.' : 'Signed in.'))
  }
  const createGroup = async () => {
    if (!supabase || !user || !newGroup.trim()) return
    setBusy(true)
    const { data, error } = await supabase.from('notely_groups').insert({ user_id: user.id, name: newGroup.trim() }).select('id,name,updated_at').single()
    setBusy(false)
    if (error) return setMessage(error.message)
    setNewGroup(''); setGroups(current => [data as CloudGroup, ...current]); setGroupId(data.id); setDocuments([]); setMessage('Workspace created.')
  }
  const pullCloud = async (id: string): Promise<CloudDocument[]> => {
    if (!supabase) return []
    const { data, error } = await supabase.from('notely_documents').select(CLOUD_DOCUMENT_COLUMNS).eq('group_id', id)
    if (error) throw error
    return (data as CloudDocument[]) ?? []
  }

  const applyInboundDeletes = (tombstones: CloudDocument[]) => {
    if (tombstones.length === 0) return
    const ids = new Set(tombstones.map((doc) => doc.id))
    const affected = tabs.filter((tab) => tab.cloudId && ids.has(tab.cloudId)).map((tab) => tab.id)
    if (affected.length > 0) {
      onCloseTabs(affected)
      setMessage((current) => `${current ? `${current} ` : ''}Removed ${affected.length} deleted cloud document${affected.length === 1 ? '' : 's'} locally.`)
    }
  }

  const resolveOne = async (conflict: SyncConflict, choice: ConflictChoice, cloudDocs: CloudDocument[]) => {
    if (!supabase || !user || !groupId) return
    const cloud = cloudDocs.find((doc) => doc.id === conflict.cloudId)
    const stamp = new Date().toISOString()
    if (choice === 'cloud' && cloud) {
      if (conflict.tabId !== null) {
        onApplyContent(conflict.tabId, cloud.content)
        onSyncMeta(conflict.tabId, cloud.updated_at, cloud.version ?? null)
      }
    } else if (choice === 'mine' && conflict.tabId !== null) {
      const tab = tabs.find((item) => item.id === conflict.tabId)
      if (tab?.cloudId) {
        const nextVersion = (cloud?.version ?? conflict.cloudVersion ?? 0) + 1
        const { error } = await supabase.from('notely_documents').upsert({
          id: tab.cloudId, user_id: user.id, group_id: groupId,
          name: tab.name, content: tab.content, updated_at: stamp,
          version: nextVersion, deleted_at: null,
        }, { onConflict: 'id' })
        if (error) throw error
        onSyncMeta(conflict.tabId, stamp, nextVersion)
      }
    } else if (choice === 'both' && conflict.tabId !== null) {
      const merged = resolveConflictChoice(conflict, 'both')
      onApplyContent(conflict.tabId, merged)
      const tab = tabs.find((item) => item.id === conflict.tabId)
      if (tab?.cloudId) {
        const nextVersion = (cloud?.version ?? conflict.cloudVersion ?? 0) + 1
        const { error } = await supabase.from('notely_documents').upsert({
          id: tab.cloudId, user_id: user.id, group_id: groupId,
          name: tab.name, content: merged, updated_at: stamp,
          version: nextVersion, deleted_at: null,
        }, { onConflict: 'id' })
        if (error) throw error
        onSyncMeta(conflict.tabId, stamp, nextVersion)
      }
    }
    setConflicts((current) => current.filter((item) => item.cloudId !== conflict.cloudId))
  }

  const sync = async () => {
    if (!supabase || !user || !groupId) return
    setBusy(true); setMessage('Syncing…')
    try {
      // Pull-before-push: fetch first, compare, then upsert only safe rows.
      const cloudDocs = await pullCloud(groupId)
      const plan = planSync(tabs.map((tab) => ({
        id: tab.id, name: tab.name, content: tab.content, cloudId: tab.cloudId,
        cloudUpdatedAt: tab.cloudUpdatedAt ?? null, cloudVersion: tab.cloudVersion ?? null,
      })), cloudDocs)

      // Inbound deletes win on next pull; closed locally, never resurrected.
      const tombstoneIds = new Set(plan.inboundDeletes.map((doc) => doc.id))
      applyInboundDeletes(plan.inboundDeletes)

      const liveUpserts = plan.upserts.filter((tab) => !(tab.cloudId && tombstoneIds.has(tab.cloudId)))
      if (plan.conflicts.length > 0) {
        // Surface explicit choice instead of silent overwrite; still push safe rows.
        setConflicts(plan.conflicts)
        setMessage(`${plan.conflicts.length} conflict${plan.conflicts.length === 1 ? '' : 's'} need${plan.conflicts.length === 1 ? 's' : ''} your choice. Safe documents sync normally.`)
      }

      const stamp = new Date().toISOString()
      const rows = liveUpserts.map(tab => {
        const id = tab.cloudId ?? crypto.randomUUID()
        if (!tab.cloudId) onSetCloudId(tab.id, id)
        const cloud = cloudDocs.find((doc) => doc.id === id)
        return {
          id, user_id: user.id, group_id: groupId, name: tab.name, content: tab.content,
          updated_at: stamp, version: (cloud?.version ?? 0) + 1, deleted_at: null,
        }
      })
      if (rows.length > 0) {
        const { error } = await supabase.from('notely_documents').upsert(rows, { onConflict: 'id' })
        if (error) throw error
        for (const row of rows) {
          const tab = liveUpserts.find((item) => (item.cloudId ?? null) === row.id || (!item.cloudId && row.name === item.name))
          const target = tab ?? liveUpserts.find((item) => item.name === row.name && item.content === row.content)
          if (target) onSyncMeta(target.id, row.updated_at, row.version)
        }
      }
      await supabase.from('notely_groups').update({ updated_at: stamp }).eq('id', groupId)
      await loadDocuments(groupId)
      if (plan.conflicts.length === 0) {
        setMessage(`Synced ${liveUpserts.length} open document${liveUpserts.length === 1 ? '' : 's'}.`)
      } else {
        setMessage((current) => `${current} Synced ${liveUpserts.length} safe document${liveUpserts.length === 1 ? '' : 's'}.`)
      }
    } catch (error) { setMessage(error instanceof Error ? error.message : String(error)) }
    finally { setBusy(false) }
  }

  const deleteCloud = async (cloudId: string) => {
    if (!supabase || !user || !groupId) return
    const confirmed = window.confirm('Delete this cloud document for all devices?')
    if (!confirmed) return
    setBusy(true); setMessage('Deleting…')
    try {
      const local = tabs.find((tab) => tab.cloudId === cloudId)
      const stamp = new Date().toISOString()
      // Tombstone, not hard delete, so other devices remove it on next pull.
      const { error } = await supabase.from('notely_documents').upsert({
        id: cloudId, user_id: user.id, group_id: groupId,
        name: local?.name ?? 'Deleted document', content: local?.content ?? '',
        updated_at: stamp, version: 1, deleted_at: stamp,
      }, { onConflict: 'id' })
      if (error) throw error
      onDeleteTab(local?.id ?? -1)
      await loadDocuments(groupId)
      setMessage('Cloud document deleted.')
    } catch (error) { setMessage(error instanceof Error ? error.message : String(error)) }
    finally { setBusy(false) }
  }
  if (!supabaseConfigured) return <aside className="cloud-panel"><strong>Cloud workspaces</strong><p>Set <code>VITE_SUPABASE_URL</code> and <code>VITE_SUPABASE_ANON_KEY</code> to enable cloud sync.</p></aside>
  return <aside className="cloud-panel">
    <div className="cloud-heading"><strong><Cloud size={16}/> Cloud workspaces</strong>{user && <button onClick={() => void supabase!.auth.signOut()} title="Sign out"><LogOut size={15}/></button>}</div>
    {!user ? <form onSubmit={event => { event.preventDefault(); void signIn(false) }}>
      <input type="email" required placeholder="Email" value={email} onChange={event => setEmail(event.target.value)} />
      <input type="password" required minLength={6} placeholder="Password" value={password} onChange={event => setPassword(event.target.value)} />
      <button disabled={busy}><LogIn size={14}/> Sign in</button><button type="button" disabled={busy} onClick={() => void signIn(true)}>Create account</button>
    </form> : <>
      <div className="cloud-user">{user.email}</div>
      <div className="cloud-create"><input placeholder="New workspace name" value={newGroup} onChange={event => setNewGroup(event.target.value)} onKeyDown={event => { if (event.key === 'Enter') void createGroup() }}/><button disabled={busy || !newGroup.trim()} onClick={() => void createGroup()} title="Create workspace"><Plus size={15}/></button></div>
      <select value={groupId} onChange={event => { setGroupId(event.target.value); void loadDocuments(event.target.value).catch(error => setMessage(error.message)) }}><option value="">Choose a workspace</option>{groups.map(group => <option key={group.id} value={group.id}>{group.name}</option>)}</select>
      <button className="cloud-sync" disabled={busy || !groupId || tabs.length === 0} onClick={() => void sync()}><RefreshCw size={14}/> Sync open tabs to workspace</button>
      {conflicts.length > 0 && <div className="cloud-conflicts" role="alertdialog" aria-label="Sync conflicts">
        <strong>{conflicts.length} sync conflict{conflicts.length === 1 ? '' : 's'}</strong>
        <p>Cloud changed since your last sync. Choose per document — nothing was overwritten.</p>
        {conflicts.map(conflict => <div key={conflict.cloudId} className="cloud-conflict">
          <span>{conflict.name}</span>
          <small>Cloud {new Date(conflict.cloudUpdatedAt).toLocaleString()}{conflict.localUpdatedAt ? ` · yours since ${new Date(conflict.localUpdatedAt).toLocaleString()}` : ''}</small>
          <div className="cloud-conflict-actions">
            <button disabled={busy} onClick={() => void pullCloud(groupId).then(docs => resolveOne(conflict, 'mine', docs)).catch(error => setMessage(error.message))}>Keep mine</button>
            <button disabled={busy} onClick={() => void pullCloud(groupId).then(docs => resolveOne(conflict, 'cloud', docs)).catch(error => setMessage(error.message))}>Use cloud</button>
            <button disabled={busy} onClick={() => void pullCloud(groupId).then(docs => resolveOne(conflict, 'both', docs)).catch(error => setMessage(error.message))}>Keep both</button>
          </div>
        </div>)}
      </div>}
      <div className="cloud-documents">{documents.length ? documents.map(document => <div key={document.id} className="cloud-document-row"><button onClick={() => onOpen(document)}><span>{document.name}</span><small>{new Date(document.updated_at).toLocaleDateString()}</small></button><button title="Delete cloud document" onClick={() => void deleteCloud(document.id)}><Trash2 size={14}/></button></div>) : <span className="cloud-empty">No synced documents</span>}</div>
    </>}
    {message && <div className="cloud-message" role="status">{message}</div>}
  </aside>
}
