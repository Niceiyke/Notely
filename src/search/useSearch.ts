import { useMemo, useState } from 'react'
import {
  buildSearchRegExp,
  countMatches,
  findMatches,
  nextMatchIndex,
  prevMatchIndex,
  replaceAllWithOptions,
  type SearchOptions,
} from '../lib/search'

export type SearchController = ReturnType<typeof useSearch>

export function useSearch(opts: {
  getContent: () => string
  applyContent: (next: string) => void
  selectRange: (from: number, to: number) => void
  getCursorTo: () => number
  getCursorFrom: () => number
  setStatus: (status: string) => void
}) {
  const { getContent, applyContent, selectRange, getCursorTo, getCursorFrom, setStatus } = opts
  const [searchOpen, setSearchOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [caseSensitive, setCaseSensitive] = useState(false)
  const [regexMode, setRegexMode] = useState(false)
  const [wholeWord, setWholeWord] = useState(false)
  const [replaceWith, setReplaceWith] = useState('')
  const [matchCount, setMatchCount] = useState(0)
  const [matchIndex, setMatchIndex] = useState(-1)
  const [searchError, setSearchError] = useState<string | null>(null)

  const searchOptions: SearchOptions = useMemo(
    () => ({ caseSensitive, regex: regexMode, wholeWord }),
    [caseSensitive, regexMode, wholeWord],
  )

  const searchMatches = (content: string) => findMatches(content, query, searchOptions)

  const refreshMatchCount = (content: string) => {
    if (!query) {
      setMatchCount(0)
      setMatchIndex(-1)
      setSearchError(null)
      return []
    }
    if (regexMode && buildSearchRegExp(query, searchOptions) === null) {
      setSearchError('Invalid regular expression')
      setMatchCount(0)
      setMatchIndex(-1)
      return []
    }
    setSearchError(null)
    const matches = searchMatches(content)
    setMatchCount(matches.length)
    setMatchIndex(matches.length > 0 ? 0 : -1)
    return matches
  }

  const selectMatch = (from: number, to: number) => {
    selectRange(from, to)
  }

  const gotoMatch = (index: number, matches?: { from: number; to: number }[]) => {
    const list = matches ?? searchMatches(getContent())
    if (list.length === 0) {
      if (regexMode && query && buildSearchRegExp(query, searchOptions) === null) {
        setStatus('Invalid regular expression')
      } else {
        setStatus('No matches found')
      }
      return
    }
    const wrapped = ((index % list.length) + list.length) % list.length
    setMatchIndex(wrapped)
    const m = list[wrapped]
    selectMatch(m.from, m.to)
    setStatus(`Match ${wrapped + 1} of ${list.length}`)
  }

  const findNext = () => {
    if (!query) return setStatus('Type something to find')
    const content = getContent()
    const matches = searchMatches(content)
    setMatchCount(matches.length)
    if (matches.length === 0) {
      setMatchIndex(-1)
      if (regexMode && buildSearchRegExp(query, searchOptions) === null) return setStatus('Invalid regular expression')
      return setStatus('No matches found')
    }
    gotoMatch(nextMatchIndex(matches, getCursorTo()), matches)
  }

  const findPrev = () => {
    if (!query) return setStatus('Type something to find')
    const content = getContent()
    const matches = searchMatches(content)
    setMatchCount(matches.length)
    if (matches.length === 0) {
      setMatchIndex(-1)
      if (regexMode && buildSearchRegExp(query, searchOptions) === null) return setStatus('Invalid regular expression')
      return setStatus('No matches found')
    }
    gotoMatch(prevMatchIndex(matches, getCursorFrom()), matches)
  }

  const findAll = () => {
    if (!query) return setStatus('Type something to find')
    const content = getContent()
    const matches = refreshMatchCount(content)
    if (matches.length === 0) {
      if (regexMode && buildSearchRegExp(query, searchOptions) === null) return setStatus('Invalid regular expression')
      return setStatus('No matches found')
    }
    setStatus(`${matches.length} match${matches.length === 1 ? '' : 'es'} found`)
    gotoMatch(0, matches)
  }

  const replaceOne = () => {
    if (!query) return setStatus('Type something to find')
    if (regexMode && buildSearchRegExp(query, searchOptions) === null) return setStatus('Invalid regular expression')
    const content = getContent()
    const matches = searchMatches(content)
    if (matches.length === 0) return setStatus('No matches found')
    const cursor = getCursorTo()
    // Prefer the selected match if cursor sits on one; else forward-wrap.
    // selectRange focuses the view, so after gotoMatch the selection equals the target.
    let target = -1
    // We cannot read selection directly here; use cursor proximity.
    target = nextMatchIndex(matches, cursor)
    const m = matches[target]
    const next = content.slice(0, m.from) + replaceWith + content.slice(m.to)
    applyContent(next)
    const after = searchMatches(next)
    setMatchCount(after.length)
    setMatchIndex(after.length > 0 ? target % after.length : -1)
    setStatus('1 replacement made')
  }

  const replaceOneAt = (from: number, to: number) => {
    if (!query) return setStatus('Type something to find')
    if (regexMode && buildSearchRegExp(query, searchOptions) === null) return setStatus('Invalid regular expression')
    const content = getContent()
    const matches = searchMatches(content)
    if (matches.length === 0) return setStatus('No matches found')
    let target = matches.findIndex((m) => from === m.from && to === m.to)
    if (target < 0) target = nextMatchIndex(matches, to)
    const m = matches[target]
    const next = content.slice(0, m.from) + replaceWith + content.slice(m.to)
    applyContent(next)
    const after = searchMatches(next)
    setMatchCount(after.length)
    setMatchIndex(after.length > 0 ? target % after.length : -1)
    setStatus('1 replacement made')
  }

  const replaceAll = () => {
    if (!query) return setStatus('Type something to find')
    if (regexMode && buildSearchRegExp(query, searchOptions) === null) return setStatus('Invalid regular expression')
    const content = getContent()
    const { text: next, count } = replaceAllWithOptions(content, query, replaceWith, searchOptions)
    if (count === 0) {
      setMatchCount(0)
      setMatchIndex(-1)
      return setStatus('No matches found')
    }
    applyContent(next)
    const after = countMatches(next, query, searchOptions)
    setMatchCount(after)
    setMatchIndex(-1)
    setStatus(`${count} replacement${count === 1 ? '' : 's'} made`)
  }

  return {
    searchOpen, setSearchOpen,
    query, setQuery,
    caseSensitive, setCaseSensitive,
    regexMode, setRegexMode,
    wholeWord, setWholeWord,
    replaceWith, setReplaceWith,
    matchCount, setMatchCount,
    matchIndex, setMatchIndex,
    searchError, setSearchError,
    searchOptions,
    searchMatches, refreshMatchCount,
    gotoMatch, findNext, findPrev, findAll, replaceOne, replaceOneAt, replaceAll,
  }
}
