import { open as openDialog, save as saveDialog } from '@tauri-apps/plugin-dialog'
import { readTextFile, writeTextFile } from '@tauri-apps/plugin-fs'
import type { DocumentTab } from '../editor/document'

export async function openNativeFile(opts: {
  tabs: DocumentTab[]
  openTab: (tab: DocumentTab) => void
  rememberFile: (path: string) => void
  setStatus: (s: string) => void
}) {
  try {
    const selected = await openDialog({ multiple: false, directory: false, title: 'Open file' })
    if (!selected || Array.isArray(selected)) return
    const content = await readTextFile(selected)
    opts.rememberFile(selected)
    const name = selected.split(/[\\/]/).pop() || 'Untitled.txt'
    opts.openTab({ id: Date.now(), name, path: selected, content, dirty: false })
    opts.setStatus(`Opened ${name}`)
  } catch (error) {
    console.error('Native open failed:', error)
    opts.setStatus(`Open failed: ${String(error)}`)
  }
}

export async function openPathAsTab(path: string, opts: {
  tabs: DocumentTab[]
  setActiveId: (id: number) => void
  openTab: (tab: DocumentTab) => void
  setRecentOpen: (open: boolean) => void
  rememberFile: (path: string) => void
  setStatus: (s: string) => void
  setRecentFiles: React.Dispatch<React.SetStateAction<string[]>>
}) {
  const alreadyOpen = opts.tabs.find((tab) => tab.path === path)
  if (alreadyOpen) {
    opts.setActiveId(alreadyOpen.id)
    opts.setRecentOpen(false)
    return
  }
  try {
    const content = await readTextFile(path)
    const name = path.split(/[\\/]/).pop() || 'Untitled.txt'
    opts.openTab({ id: Date.now(), name, path, content, dirty: false })
    opts.setRecentOpen(false)
    opts.rememberFile(path)
    opts.setStatus(`Opened ${name}`)
  } catch (error) {
    opts.setStatus(`Recent file unavailable: ${String(error)}`)
    opts.setRecentFiles((current) => current.filter((item) => item !== path))
  }
}

export function openFileObject(file: File, opts: {
  openTab: (tab: DocumentTab) => void
  setStatus: (s: string) => void
}) {
  const reader = new FileReader()
  reader.onload = () => {
    opts.openTab({ id: Date.now(), name: file.name, content: String(reader.result ?? ''), dirty: false })
    opts.setStatus(`Opened ${file.name}`)
  }
  reader.readAsText(file)
}

export async function saveActiveTab(opts: {
  active: DocumentTab
  activeId: number
  isTauri: boolean
  setTabs: React.Dispatch<React.SetStateAction<DocumentTab[]>>
  rememberFile: (path: string) => void
  setStatus: (s: string) => void
  saveAs: () => Promise<void>
}) {
  const { active, activeId, isTauri } = opts
  if (isTauri && active.path) {
    try {
      await writeTextFile(active.path, active.content)
      opts.rememberFile(active.path)
      opts.setTabs((current) => current.map((tab) => (tab.id === activeId ? { ...tab, dirty: false } : tab)))
      opts.setStatus(`Saved ${active.name}`)
    } catch (error) {
      console.error('Native save failed:', error)
      opts.setStatus(`Save failed: ${String(error)}`)
    }
    return
  }
  if (isTauri) return opts.saveAs()
  const blob = new Blob([active.content], { type: 'text/plain;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = active.name
  anchor.click()
  URL.revokeObjectURL(url)
  opts.setTabs((current) => current.map((tab) => (tab.id === activeId ? { ...tab, dirty: false } : tab)))
  opts.setStatus(`Saved ${active.name}`)
}

export async function saveActiveTabAs(opts: {
  active: DocumentTab
  activeId: number
  isTauri: boolean
  setTabs: React.Dispatch<React.SetStateAction<DocumentTab[]>>
  rememberFile: (path: string) => void
  setStatus: (s: string) => void
}) {
  const { active, activeId, isTauri } = opts
  if (isTauri) {
    try {
      const selected = await saveDialog({ defaultPath: active.name, title: 'Save file as' })
      if (!selected) return
      await writeTextFile(selected, active.content)
      opts.rememberFile(selected)
      const name = selected.split(/[\\/]/).pop() || active.name
      opts.setTabs((current) =>
        current.map((tab) => (tab.id === activeId ? { ...tab, name, path: selected, dirty: false } : tab)),
      )
      opts.setStatus(`Saved ${name}`)
    } catch (error) {
      console.error('Native Save As failed:', error)
      opts.setStatus(`Save As failed: ${String(error)}`)
    }
    return
  }
  const requestedName = window.prompt('Save file as', active.name)
  const name = requestedName?.trim()
  if (!name) return
  const blob = new Blob([active.content], { type: 'text/plain;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = name
  anchor.click()
  URL.revokeObjectURL(url)
  opts.setTabs((current) => current.map((tab) => (tab.id === activeId ? { ...tab, name, dirty: false } : tab)))
  opts.setStatus(`Saved ${name}`)
}
