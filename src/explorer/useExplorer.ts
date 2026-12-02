import { useState } from 'react'
import { open as openDialog } from '@tauri-apps/plugin-dialog'
import { readDir, mkdir, remove, rename, writeTextFile } from '@tauri-apps/plugin-fs'

export type ExplorerEntry = { name: string; path: string; parent: string; isDirectory: boolean; depth: number }

export function useExplorer(opts: { openPath: (path: string) => void | Promise<void>; setStatus: (s: string) => void }) {
  const { openPath, setStatus } = opts
  const [folderPath, setFolderPath] = useState<string | null>(null)
  const [selectedFolder, setSelectedFolder] = useState<string | null>(null)
  const [folderEntries, setFolderEntries] = useState<ExplorerEntry[]>([])
  const [expandedFolders, setExpandedFolders] = useState<Set<string>>(new Set())
  const [explorerQuery, setExplorerQuery] = useState('')
  const [contextMenu, setContextMenu] = useState<{ x: number; y: number; entry: { path: string; name: string; isDirectory: boolean } } | null>(null)

  const loadExplorer = async (root: string) => {
    const result: ExplorerEntry[] = []
    const walk = async (parent: string, depth: number) => {
      const entries = await readDir(parent)
      for (const entry of entries.sort((a, b) => (a.name || '').localeCompare(b.name || ''))) {
        if (!entry.name) continue
        const path = `${parent.replace(/[\\/]$/, '')}/${entry.name}`
        result.push({ name: entry.name, path, parent, isDirectory: Boolean(entry.isDirectory), depth })
        if (entry.isDirectory) await walk(path, depth + 1)
      }
    }
    await walk(root, 0)
    setFolderEntries(result)
  }

  const openFolder = async () => {
    try {
      const selected = await openDialog({ directory: true, multiple: false, title: 'Open folder' })
      if (!selected || Array.isArray(selected)) return
      setFolderPath(selected)
      setSelectedFolder(selected)
      setExpandedFolders(new Set([selected]))
      await loadExplorer(selected)
      setStatus(`Opened folder ${selected.split(/[\\/]/).pop() || selected}`)
    } catch (error) {
      setStatus(`Open folder failed: ${String(error)}`)
    }
  }

  const refreshExplorer = async () => {
    if (folderPath) await loadExplorer(folderPath)
    setStatus('Explorer refreshed')
  }
  const toggleFolder = (path: string) => {
    setSelectedFolder(path)
    setExpandedFolders((current) => {
      const next = new Set(current)
      if (next.has(path)) next.delete(path)
      else next.add(path)
      return next
    })
  }
  const openFolderEntry = async (entry: { path?: string; isDirectory?: boolean }) => {
    if (entry.path && entry.isDirectory) setSelectedFolder(entry.path)
    else if (entry.path) await openPath(entry.path)
  }
  const newExplorerFile = async () => {
    const parent = selectedFolder || folderPath
    if (!parent) return
    const name = window.prompt(`New file in ${parent.split(/[\\/]/).pop()}`)
    if (!name) return
    await writeTextFile(`${parent}/${name}`, '')
    await refreshExplorer()
  }
  const newExplorerFolder = async () => {
    const parent = selectedFolder || folderPath
    if (!parent) return
    const name = window.prompt(`New folder in ${parent.split(/[\\/]/).pop()}`)
    if (!name) return
    await mkdir(`${parent}/${name}`)
    await refreshExplorer()
  }
  const renameExplorerEntry = async (entry: { path: string; name: string }) => {
    const name = window.prompt('Rename', entry.name)
    if (!name || name === entry.name) return
    await rename(entry.path, `${entry.path.slice(0, entry.path.length - entry.name.length)}${name}`)
    await refreshExplorer()
  }
  const deleteExplorerEntry = async (entry: { path: string; name: string }) => {
    if (!window.confirm(`Delete ${entry.name}?`)) return
    await remove(entry.path, { recursive: true })
    await refreshExplorer()
  }

  return {
    folderPath, setFolderPath,
    selectedFolder, setSelectedFolder,
    folderEntries, setFolderEntries,
    expandedFolders, setExpandedFolders,
    explorerQuery, setExplorerQuery,
    contextMenu, setContextMenu,
    loadExplorer, openFolder, refreshExplorer, toggleFolder, openFolderEntry,
    newExplorerFile, newExplorerFolder, renameExplorerEntry, deleteExplorerEntry,
  }
}
