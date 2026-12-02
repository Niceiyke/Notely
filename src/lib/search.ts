export type SearchOptions = {
  caseSensitive: boolean
  regex: boolean
  wholeWord: boolean
}

export type SearchMatch = { from: number; to: number; text: string }

export function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

function isWordChar(char: string | undefined): boolean {
  return char !== undefined && /[A-Za-z0-9_]/.test(char)
}

/** Build the RegExp for a query + options. Returns null for empty query or invalid regex. */
export function buildSearchRegExp(query: string, options: SearchOptions): RegExp | null {
  if (!query) return null
  const flags = options.caseSensitive ? 'g' : 'gi'
  try {
    if (options.regex) {
      const source = options.wholeWord ? `\\b(?:${query})\\b` : query
      return new RegExp(source, flags)
    }
    const escaped = escapeRegExp(query)
    const source = options.wholeWord ? `\\b${escaped}\\b` : escaped
    return new RegExp(source, flags)
  } catch {
    return null
  }
}

/** Find all non-overlapping matches. Empty array for empty query or invalid regex. */
export function findMatches(content: string, query: string, options: SearchOptions): SearchMatch[] {
  const re = buildSearchRegExp(query, options)
  if (!re) return []
  // Ensure global flag for matchAll-style loop.
  const flags = re.flags.includes('g') ? re.flags : re.flags + 'g'
  const global = new RegExp(re.source, flags)
  const matches: SearchMatch[] = []
  let m: RegExpExecArray | null
  // Guard against zero-length matches causing infinite loops.
  while ((m = global.exec(content)) !== null) {
    const text = m[0]
    const from = m.index
    const to = from + text.length
    if (text.length === 0) {
      global.lastIndex += 1
      continue
    }
    matches.push({ from, to, text })
    // Extra guard for regexes that can match empty strings.
    if (global.lastIndex === from) global.lastIndex += 1
  }
  return matches
}

export function countMatches(content: string, query: string, options: SearchOptions): number {
  return findMatches(content, query, options).length
}

/** Find the next match index after position (wraps). Returns -1 when no matches. */
export function nextMatchIndex(matches: SearchMatch[], position: number): number {
  if (matches.length === 0) return -1
  for (let i = 0; i < matches.length; i++) {
    if (matches[i].from >= position) return i
  }
  return 0
}

/** Find the previous match index before position (wraps). Returns -1 when no matches. */
export function prevMatchIndex(matches: SearchMatch[], position: number): number {
  if (matches.length === 0) return -1
  for (let i = matches.length - 1; i >= 0; i--) {
    if (matches[i].from < position) return i
  }
  return matches.length - 1
}

export function replaceAllWithOptions(
  content: string,
  query: string,
  replacement: string,
  options: SearchOptions,
): { text: string; count: number } {
  const matches = findMatches(content, query, options)
  if (matches.length === 0) return { text: content, count: 0 }
  // Apply from the end so offsets stay valid. Replacement is literal text.
  let text = content
  for (let i = matches.length - 1; i >= 0; i--) {
    const m = matches[i]
    text = text.slice(0, m.from) + replacement + text.slice(m.to)
  }
  return { text, count: matches.length }
}

/** Replace the match at matchIndex (from findMatches). Returns updated text. */
export function replaceOneWithOptions(
  content: string,
  query: string,
  replacement: string,
  options: SearchOptions,
  matchIndex: number,
): { text: string; replaced: boolean } {
  const matches = findMatches(content, query, options)
  if (matchIndex < 0 || matchIndex >= matches.length) return { text: content, replaced: false }
  const m = matches[matchIndex]
  return {
    text: content.slice(0, m.from) + replacement + content.slice(m.to),
    replaced: true,
  }
}

// Word-boundary helper exported for tests that want explicit checks.
export function hasWordBoundaries(content: string, from: number, to: number): boolean {
  const before = from > 0 ? content[from - 1] : undefined
  const after = to < content.length ? content[to] : undefined
  return !isWordChar(before) && !isWordChar(after)
}
