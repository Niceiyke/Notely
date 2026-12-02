import { Check } from 'lucide-react'
import type { DocumentTab } from '../editor/document'

export function StatusBar(props: { status: string; active: DocumentTab; cursor: { line: number; column: number }; wrap: boolean }) {
  const { status, active, cursor, wrap } = props
  const lines = active.content.split('\n').length
  return (
    <footer className="statusbar">
      <span>{status}</span>
      <span className="status-right">
        <span>Ln {cursor.line}, Col {cursor.column}</span>
        <span>{lines} {lines === 1 ? 'line' : 'lines'}</span>
        <span>{active.content.length} characters</span>
        <span>UTF-8</span>
        <span>{wrap ? 'Wrap: on' : 'Wrap: off'}</span>
        <span><Check size={13} /> Recovery on</span>
      </span>
    </footer>
  )
}
