import { useEffect, useRef, useState } from 'react'
import { EditorState } from '@codemirror/state'
import { EditorView } from '@codemirror/view'
import CloudWorkspace from './CloudWorkspace'
import { saveAutosave } from './lib/autosave'
import { isTauri, type DocumentTab } from './editor/document'
import { formatWithPrettier, parserForFile } from './editor/formatter'
import { useEditorView } from './editor/useEditorView'
import type { SearchRef } from './editor/searchHighlight'
import { useTabs } from './tabs/useTabs'
import { useSearch } from './search/useSearch'
import { SearchBar } from './search/SearchBar'
import { useExplorer } from './explorer/useExplorer'
import { ExplorerPanel } from './explorer/ExplorerPanel'
import { useRecentFiles } from './explorer/useRecentFiles'
import { openFileObject, openNativeFile, openPathAsTab, saveActiveTab, saveActiveTabAs } from './explorer/files'
import { useSettings } from './settings/useSettings'
import { SettingsPanel } from './settings/SettingsPanel'
import { TopBar } from './components/TopBar'
import { TabsBar } from './components/TabsBar'
import { StatusBar } from './components/StatusBar'

export default function App() {
  const { tabs, setTabs, activeId, setActiveId } = useTabs()
  const { dark, setDark, wrap, setWrap, settingsOpen, setSettingsOpen, cloudOpen, setCloudOpen, fontSize, setFontSize, tabSize, setTabSize } = useSettings()
  const [status, setStatus] = useState('Ready')
  const [cursor, setCursor] = useState({ line: 1, column: 1 })
  const [editorError, setEditorError] = useState(false)
  const { recentFiles, setRecentFiles, recentOpen, setRecentOpen, rememberFile } = useRecentFiles()
  const editorRef = useRef<HTMLDivElement>(null)
  const viewRef = useRef<EditorView | null>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)
  // Per-tab EditorState cache preserving undo history, cursor, and scroll.
  const tabStatesRef = useRef(new Map<number, EditorState>())
  const tabScrollRef = useRef(new Map<number, { left: number; top: number }>())
  const activeIdRef = useRef(activeId)
  activeIdRef.current = activeId
  const active = tabs.find((tab) => tab.id === activeId) ?? tabs[0]

  const updateContent = (content: string) =>
    setTabs((current) => current.map((tab) => (tab.id === activeId ? { ...tab, content, dirty: true } : tab)))

  const openTab = (tab: DocumentTab) => {
    setTabs((current) => [...current, tab])
    setActiveId(tab.id)
  }

  const openRecentFile = (path: string) =>
    openPathAsTab(path, { tabs, setActiveId, openTab, setRecentOpen, rememberFile, setStatus, setRecentFiles })

  const explorer = useExplorer({ openPath: openRecentFile, setStatus })

  const search = useSearch({
    getContent: () => viewRef.current?.state.doc.toString() ?? active.content,
    applyContent: (next: string) => {
      const view = viewRef.current
      const from = 0
      const to = view?.state.doc.length ?? active.content.length
      if (view) view.dispatch({ changes: { from, to, insert: next } })
      else updateContent(next)
    },
    selectRange: (from: number, to: number) => {
      viewRef.current?.dispatch({ selection: { anchor: from, head: to }, scrollIntoView: true })
      viewRef.current?.focus()
    },
    getCursorTo: () => viewRef.current?.state.selection.main.to ?? 0,
    getCursorFrom: () => viewRef.current?.state.selection.main.from ?? 0,
    setStatus,
  })
  const { searchOptions, refreshMatchCount } = search
  const searchStateRef: SearchRef = useRef({ query: search.query, options: searchOptions })
  searchStateRef.current = { query: search.query, options: searchOptions }

  useEditorView({
    refs: { editorRef, viewRef, tabStatesRef, tabScrollRef, activeIdRef },
    tabs,
    activeId,
    active,
    dark,
    wrap,
    fontSize,
    tabSize,
    searchRef: searchStateRef,
    onUpdateContent: updateContent,
    onCursor: (line, column) => setCursor({ line, column }),
    onEditorError: setEditorError,
    onStatus: setStatus,
  })

  // Keep match counts live as the query, options, or document change.
  useEffect(() => {
    refreshMatchCount(viewRef.current?.state.doc.toString() ?? active.content)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search.query, search.caseSensitive, search.regexMode, search.wholeWord, activeId, tabs])

  // Autosave status indicator (persistence itself lives in useTabs).
  useEffect(() => {
    if (tabs.length === 0) return
    const timer = window.setTimeout(() => {
      try {
        saveAutosave(tabs, activeId)
      } catch {
        /* Ignore storage failures (private mode, quota). */
      }
      setStatus((current) => (current === 'Ready' || current === 'Auto-saved' ? 'Auto-saved' : current))
    }, 800)
    return () => window.clearTimeout(timer)
  }, [tabs, activeId])

  const newFile = () => {
    const id = Date.now()
    setTabs((current) => [...current, { id, name: 'Untitled.txt', content: '', dirty: false }])
    setActiveId(id)
    setStatus('New document')
  }

  const closeTab = (id: number) => {
    const tab = tabs.find((item) => item.id === id)
    if (!tab) return
    if (tab.dirty && !window.confirm(`${tab.name} has unsaved changes. Close it anyway?`)) return
    if (tabs.length === 1) return
    tabStatesRef.current.delete(id)
    tabScrollRef.current.delete(id)
    const next = tabs.filter((item) => item.id !== id)
    setTabs(next)
    if (id === activeId) setActiveId(next[Math.max(0, next.length - 1)].id)
  }

  // Close tabs by id without confirmations (used for inbound cloud deletes).
  const closeTabsSilently = (ids: number[]) => {
    if (ids.length === 0) return
    const doomed = new Set(ids)
    for (const id of doomed) {
      tabStatesRef.current.delete(id)
      tabScrollRef.current.delete(id)
    }
    setTabs((current) => {
      const next = current.filter((tab) => !doomed.has(tab.id))
      if (next.length === 0) return current
      if (doomed.has(activeId)) {
        const fallback = next[next.length - 1]
        setActiveId(fallback.id)
      }
      return next
    })
  }

  const formatDocument = async () => {
    if (!active) return
    if (!parserForFile(active.name)) return setStatus('Formatting supports JSON, JavaScript, TypeScript, CSS, HTML, and Markdown')
    const content = viewRef.current?.state.doc.toString() ?? active.content
    try {
      const formatted = await formatWithPrettier(content, active.name)
      if (viewRef.current) viewRef.current.dispatch({ changes: { from: 0, to: content.length, insert: formatted } })
      else updateContent(formatted)
      setStatus(`Formatted ${active.name}`)
    } catch (error) {
      console.error('Format failed:', error)
      setStatus(`Format failed: ${error instanceof Error ? error.message : String(error)}`)
    }
  }

  const saveFile = () => {
    if (!active) return
    void saveActiveTab({ active, activeId, isTauri: isTauri(), setTabs, rememberFile, setStatus, saveAs: saveFileAs })
  }

  const saveFileAs = async () => {
    if (!active) return
    await saveActiveTabAs({ active, activeId, isTauri: isTauri(), setTabs, rememberFile, setStatus })
  }

  // Desktop-style keyboard shortcuts.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.altKey && event.shiftKey && event.key.toLowerCase() === 'f') {
        event.preventDefault()
        void formatDocument()
        return
      }
      if (!(event.ctrlKey || event.metaKey)) return
      const key = event.key.toLowerCase()
      if (key === 'n') {
        event.preventDefault()
        newFile()
      }
      if (key === 'o') {
        event.preventDefault()
        isTauri() ? void openNativeFile({ tabs, openTab, rememberFile, setStatus }) : fileInputRef.current?.click()
      }
      if (key === 's') {
        event.preventDefault()
        if (event.shiftKey) void saveFileAs()
        else saveFile()
      }
      if (key === 'f') {
        event.preventDefault()
        search.setSearchOpen(true)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  })

  return (
    <div className={`app ${dark ? 'dark' : 'light'}`}>
      <TopBar
        isTauri={isTauri()}
        recentOpen={recentOpen}
        setRecentOpen={setRecentOpen}
        recentFiles={recentFiles}
        setRecentFiles={setRecentFiles}
        openRecentFile={openRecentFile}
        newFile={newFile}
        openRequest={() => (isTauri() ? void openNativeFile({ tabs, openTab, rememberFile, setStatus }) : fileInputRef.current?.click())}
        openFolder={() => void explorer.openFolder()}
        saveFile={saveFile}
        saveFileAs={() => void saveFileAs()}
        formatDocument={() => void formatDocument()}
        searchOpen={search.searchOpen}
        setSearchOpen={search.setSearchOpen}
        cloudOpen={cloudOpen}
        setCloudOpen={setCloudOpen}
        wrap={wrap}
        setWrap={setWrap}
        dark={dark}
        setDark={setDark}
        settingsOpen={settingsOpen}
        setSettingsOpen={setSettingsOpen}
        onPickFile={(file) => openFileObject(file, { openTab, setStatus })}
        fileInputRef={fileInputRef}
      />
      {cloudOpen && (
        <CloudWorkspace
          tabs={tabs}
          onSetCloudId={(tabId, cloudId) => setTabs((current) => current.map((tab) => (tab.id === tabId ? { ...tab, cloudId } : tab)))}
          onSyncMeta={(tabId, updatedAt, version) => setTabs((current) => current.map((tab) => (tab.id === tabId ? { ...tab, cloudUpdatedAt: updatedAt, cloudVersion: version, dirty: false } : tab)))}
          onCloseTabs={closeTabsSilently}
          onApplyContent={(tabId, content) => setTabs((current) => current.map((tab) => (tab.id === tabId ? { ...tab, content, dirty: true } : tab)))}
          onDeleteTab={(tabId) => {
            const target = tabs.find((tab) => tab.id === tabId)
            if (!target?.cloudId) return
            // Outbound delete: drop the local link; the tombstone already went to the cloud.
            setTabs((current) => current.map((tab) => (tab.id === tabId ? { ...tab, cloudId: undefined, cloudUpdatedAt: null, cloudVersion: null } : tab)))
          }}
          onOpen={(document) => {
            if (document.deleted_at) return
            const existing = tabs.find((tab) => tab.cloudId === document.id)
            if (existing) {
              setActiveId(existing.id)
              return
            }
            const id = Date.now()
            setTabs((current) => [...current, { id, name: document.name, content: document.content, cloudId: document.id, cloudUpdatedAt: document.updated_at, cloudVersion: document.version ?? null, dirty: false }])
            setActiveId(id)
            setStatus(`Opened cloud document ${document.name}`)
          }}
        />
      )}
      {settingsOpen && <SettingsPanel fontSize={fontSize} setFontSize={setFontSize} tabSize={tabSize} setTabSize={setTabSize} wrap={wrap} setWrap={setWrap} />}
      <ExplorerPanel explorer={explorer} />
      <TabsBar tabs={tabs} activeId={activeId} onSelect={setActiveId} onClose={closeTab} />
      {search.searchOpen && <SearchBar controller={search} />}
      <main className="editor-wrap">
        {editorError ? (
          <textarea className="plain-editor" value={active.content} onChange={(event) => updateContent(event.target.value)} spellCheck={false} />
        ) : (
          <div ref={editorRef} className="editor" />
        )}
      </main>
      <StatusBar status={status} active={active} cursor={cursor} wrap={wrap} />
    </div>
  )
}
