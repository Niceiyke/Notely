import { FileText } from 'lucide-react'
import type { useExplorer } from './useExplorer'

type Explorer = ReturnType<typeof useExplorer>

export function ExplorerPanel(props: { explorer: Explorer }) {
  const e = props.explorer
  if (!e.folderPath) return null
  const visible = e.folderEntries
    .filter((entry) => !e.explorerQuery || entry.name.toLowerCase().includes(e.explorerQuery.toLowerCase()))
    .filter((entry) => {
      let parent = entry.parent
      while (parent !== e.folderPath) {
        if (!e.expandedFolders.has(parent)) return false
        parent = parent.replace(/[\\/]?[^\\/]+$/, '')
      }
      return true
    })
  return (
    <>
      <aside className="file-sidebar">
        <div className="sidebar-title">
          <span>EXPLORER</span>
          <span>
            <button title="New file" onClick={() => void e.newExplorerFile()}>＋</button>
            <button title="New folder" onClick={() => void e.newExplorerFolder()}>▱</button>
            <button title="Refresh" onClick={() => void e.refreshExplorer()}>↻</button>
            <button onClick={() => e.setFolderPath(null)}>×</button>
          </span>
        </div>
        <input className="explorer-search" placeholder="Filter files" value={e.explorerQuery} onChange={(e2) => e.setExplorerQuery(e2.target.value)} />
        <div className="folder-name">{e.folderPath.split(/[\\/]/).pop() || e.folderPath}</div>
        {visible.map((entry) => (
          <div className="file-row" key={entry.path} onContextMenu={(ev) => { ev.preventDefault(); e.setContextMenu({ x: ev.clientX, y: ev.clientY, entry }) }}>
            <button className="file-entry" style={{ paddingLeft: `${8 + entry.depth * 14}px` }} onClick={() => (entry.isDirectory ? e.toggleFolder(entry.path) : void e.openFolderEntry(entry))}>
              {entry.isDirectory ? (e.expandedFolders.has(entry.path) ? '▾' : '▸') : <FileText size={14} />}{entry.name}
            </button>
            <button className="file-action" onClick={() => void e.renameExplorerEntry(entry)}>✎</button>
            <button className="file-action" onClick={() => void e.deleteExplorerEntry(entry)}>×</button>
          </div>
        ))}
      </aside>
      {e.contextMenu && (
        <div className="context-menu" style={{ left: e.contextMenu.x, top: e.contextMenu.y }}>
          <button onClick={() => { if (!e.contextMenu!.entry.isDirectory) void e.openFolderEntry(e.contextMenu!.entry); e.setContextMenu(null) }}>Open</button>
          <button onClick={() => { void e.renameExplorerEntry(e.contextMenu!.entry); e.setContextMenu(null) }}>Rename</button>
          <button onClick={() => { void e.deleteExplorerEntry(e.contextMenu!.entry); e.setContextMenu(null) }}>Delete</button>
        </div>
      )}
    </>
  )
}
