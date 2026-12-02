import { javascript } from '@codemirror/lang-javascript'
import { css } from '@codemirror/lang-css'
import { go } from '@codemirror/lang-go'
import { rust } from '@codemirror/lang-rust'
import { markdown } from '@codemirror/lang-markdown'
import { python } from '@codemirror/lang-python'

export function languageFor(name: string, content = '') {
  // Untitled documents do not have an extension, so make a conservative
  // guess from common code markers instead of leaving them as plain text.
  const looksLikeCode = /\b(import|export|const|let|var|function|interface|type)\b|=>/.test(content)
  if (/\.json$/i.test(name)) return javascript()
  if (/\.(js|jsx|ts|tsx)$/i.test(name) || (/\.txt$/i.test(name) && looksLikeCode)) {
    return javascript({ jsx: true, typescript: true })
  }
  if (/\.(css|scss)$/i.test(name)) return css()
  if (/\.go$/i.test(name)) return go()
  if (/\.rs$/i.test(name)) return rust()
  if (/\.md$/i.test(name)) return markdown()
  if (/\.py$/i.test(name) || (/\.txt$/i.test(name) && /\b(def|class|from .* import|print\s*\()/.test(content))) return python()
  return []
}
