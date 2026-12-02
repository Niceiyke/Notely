import { Search, Replace, X } from 'lucide-react'
import type { SearchController } from './useSearch'

export function SearchBar(props: { controller: SearchController }) {
  const c = props.controller
  return (
    <div className="searchbar">
      <Search size={16} />
      <input autoFocus placeholder="Find" aria-label="Find" value={c.query} onChange={(e) => c.setQuery(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.shiftKey ? c.findPrev() : c.findNext() } }} />
      <span className="search-count" role="status">{c.query ? (c.searchError ?? (c.matchCount > 0 ? `${c.matchIndex + 1} of ${c.matchCount}` : 'No matches')) : ''}</span>
      <button title="Previous match (Shift+Enter)" onClick={c.findPrev}>Prev</button>
      <button onClick={c.findNext}>Find next</button>
      <button onClick={c.findAll}>Find all</button>
      <button title="Match case" aria-pressed={c.caseSensitive} className={c.caseSensitive ? 'selected' : ''} onClick={() => c.setCaseSensitive((v) => !v)}>Aa</button>
      <button title="Regular expression" aria-pressed={c.regexMode} className={c.regexMode ? 'selected' : ''} onClick={() => c.setRegexMode((v) => !v)}>.*</button>
      <button title="Whole word" aria-pressed={c.wholeWord} className={c.wholeWord ? 'selected' : ''} onClick={() => c.setWholeWord((v) => !v)}>Wl</button>
      <Replace size={16} />
      <input placeholder="Replace with" aria-label="Replace with" value={c.replaceWith} onChange={(e) => c.setReplaceWith(e.target.value)} />
      <button onClick={c.replaceOne}>Replace</button>
      <button onClick={c.replaceAll}>Replace all</button>
      <button className="icon-button" onClick={() => c.setSearchOpen(false)}><X size={16} /></button>
    </div>
  )
}
