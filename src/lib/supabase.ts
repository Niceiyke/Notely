/// <reference types="vite/client" />
import { createClient, type SupabaseClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined
export const supabaseConfigured = Boolean(url && anonKey)
export const supabase: SupabaseClient | null = supabaseConfigured
  ? createClient(url!, anonKey!, { auth: { persistSession: true, autoRefreshToken: true } })
  : null

export type CloudGroup = { id: string; name: string; updated_at: string }
export type CloudDocument = {
  id: string
  group_id: string
  name: string
  content: string
  updated_at: string
  /** Optimistic-concurrency counter. Absent on rows written before the Phase 3 migration. */
  version?: number | null
  /** Tombstone marker: non-null means deleted in the cloud. Absent before migration. */
  deleted_at?: string | null
}

export const CLOUD_DOCUMENT_COLUMNS = 'id,group_id,name,content,updated_at,version,deleted_at'
