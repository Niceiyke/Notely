import { isTauri as tauriIsTauri } from '@tauri-apps/api/core'

export type DocumentTab = {
  id: number
  name: string
  content: string
  dirty: boolean
  path?: string
  cloudId?: string
  cloudUpdatedAt?: string | null
  cloudVersion?: number | null
}

export const STARTER = `Welcome to Notely.\n\nA small, focused text editor for your notes.\n\nStart typing, or open a file from your computer.`

export const isTauri = (): boolean => tauriIsTauri()
