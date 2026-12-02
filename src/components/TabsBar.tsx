import { FileText, X } from 'lucide-react'
import type { DocumentTab } from '../editor/document'

export function TabsBar(props: { tabs: DocumentTab[]; activeId: number; onSelect: (id: number) => void; onClose: (id: number) => void }) {
  const { tabs, activeId, onSelect, onClose } = props
  return (
    <div className="tabs">
      {tabs.map((tab) => (
        <div key={tab.id} className={`tab ${tab.id === activeId ? 'active' : ''}`} onClick={() => onSelect(tab.id)}>
          <FileText size={14} /><span>{tab.name}{tab.dirty ? ' •' : ''}</span>
          {tabs.length > 1 && <button onClick={(event) => { event.stopPropagation(); onClose(tab.id) }}><X size={14} /></button>}
        </div>
      ))}
    </div>
  )
}
