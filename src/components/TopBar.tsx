import { FilePlus2, FolderOpen, Save, Search, Moon, Sun, WrapText, Settings, Trash2, Cloud, X } from 'lucide-react'
import type { RefObject } from 'react'

export function TopBar(props: {
  isTauri: boolean
  recentOpen: boolean
  setRecentOpen: (v: boolean | ((v: boolean) => boolean)) => void
  recentFiles: string[]
  setRecentFiles: (v: string[] | ((v: string[]) => string[])) => void
  openRecentFile: (path: string) => void | Promise<void>
  newFile: () => void
  openRequest: () => void
  openFolder: () => void
  saveFile: () => void
  saveFileAs: () => void
  formatDocument: () => void
  searchOpen: boolean
  setSearchOpen: (v: boolean | ((v: boolean) => boolean)) => void
  cloudOpen: boolean
  setCloudOpen: (v: boolean | ((v: boolean) => boolean)) => void
  wrap: boolean
  setWrap: (v: boolean | ((v: boolean) => boolean)) => void
  dark: boolean
  setDark: (v: boolean | ((v: boolean) => boolean)) => void
  settingsOpen: boolean
  setSettingsOpen: (v: boolean | ((v: boolean) => boolean)) => void
  onPickFile: (file: File) => void
  fileInputRef: RefObject<HTMLInputElement | null>
}) {
  const {
    isTauri, recentOpen, setRecentOpen, recentFiles, setRecentFiles, openRecentFile,
    newFile, openRequest, openFolder, saveFile, saveFileAs, formatDocument,
    searchOpen, setSearchOpen, cloudOpen, setCloudOpen, wrap, setWrap,
    dark, setDark, settingsOpen, setSettingsOpen, onPickFile, fileInputRef,
  } = props
  return (
    <header className="topbar">
      <div className="brand"><span className="brand-mark">N</span><strong>Notely</strong><span className="version">personal editor</span></div>
      <nav className="toolbar">
        <button title="New file" onClick={newFile}><FilePlus2 size={17} /><span>New</span></button>
        <button title="Open file" onClick={openRequest}><FolderOpen size={17} /><span>Open</span></button>
        {isTauri && <button title="Open folder" onClick={() => void openFolder()}><FolderOpen size={17} /><span>Folder</span></button>}
        {isTauri && (
          <div className="recent-wrap">
            <button title="Recent files" className={recentOpen ? 'selected' : ''} onClick={() => setRecentOpen((v) => !v)}>Recent</button>
            {recentOpen && (
              <div className="recent-menu">
                {recentFiles.length === 0 ? <span>No recent files</span> : <>
                  {recentFiles.map((path) => (
                    <div className="recent-item" key={path}>
                      <button title={`Open ${path}`} onClick={() => void openRecentFile(path)}>{path}</button>
                      <button className="recent-remove" title="Remove from recent files" aria-label={`Remove ${path} from recent files`} onClick={() => {
                        const next = recentFiles.filter((item) => item !== path)
                        setRecentFiles(next)
                        localStorage.setItem('notely-recent-files', JSON.stringify(next))
                      }}><X size={14} /></button>
                    </div>
                  ))}
                  <button className="recent-clear" onClick={() => { setRecentFiles([]); localStorage.removeItem('notely-recent-files') }}><Trash2 size={13} /> Clear recent files</button>
                </>}
              </div>
            )}
          </div>
        )}
        <button title="Save file (Ctrl+S)" onClick={saveFile}><Save size={17} /><span>Save</span></button>
        <button title="Save As (Ctrl+Shift+S)" onClick={saveFileAs}><Save size={17} /><span>Save As</span></button>
        <button title="Format document (Shift+Alt+F)" onClick={() => void formatDocument()}><span>Format</span></button>
        <span className="divider" />
        <button className={searchOpen ? 'selected' : ''} title="Find and replace" onClick={() => setSearchOpen((v) => !v)}><Search size={17} /><span>Find</span></button>
      </nav>
      <div className="actions">
        <button title="Cloud workspaces" className={cloudOpen ? 'selected' : ''} onClick={() => setCloudOpen((v) => !v)}><Cloud size={17} /></button>
        <button title="Toggle word wrap" className={wrap ? 'selected' : ''} onClick={() => setWrap((v) => !v)}><WrapText size={17} /></button>
        <button title="Toggle theme" onClick={() => setDark((v) => !v)}>{dark ? <Sun size={17} /> : <Moon size={17} />}</button>
        <button title="Editor settings" className={settingsOpen ? 'selected' : ''} onClick={() => setSettingsOpen((v) => !v)}><Settings size={17} /></button>
      </div>
      <input ref={fileInputRef} type="file" hidden onChange={(event) => { const file = event.target.files?.[0]; if (file) onPickFile(file); event.target.value = '' }} />
    </header>
  )
}
