import { Decoration, ViewPlugin, type EditorView } from '@codemirror/view'
import { buildSearchRegExp, type SearchOptions } from '../lib/search'

export type SearchRef = { current: { query: string; options: SearchOptions } }

export function searchHighlighter(searchRef: SearchRef) {
  const mark = Decoration.mark({ class: 'cm-searchMatch' })
  return ViewPlugin.fromClass(
    class {
      decorations = Decoration.none
      constructor(view: EditorView) {
        this.decorations = this.build(view)
      }
      update(update: { view: EditorView; docChanged: boolean; selectionSet: boolean; transactions: readonly unknown[] }) {
        if (update.docChanged || update.selectionSet || update.transactions.length) this.decorations = this.build(update.view)
      }
      build(view: EditorView) {
        const { query, options } = searchRef.current
        const re = buildSearchRegExp(query, options)
        if (!re) return Decoration.none
        const text = view.state.doc.toString()
        const ranges: ReturnType<typeof mark.range>[] = []
        const flags = re.flags.includes('g') ? re.flags : re.flags + 'g'
        const global = new RegExp(re.source, flags)
        let m: RegExpExecArray | null
        while ((m = global.exec(text)) !== null) {
          if (m[0].length === 0) {
            global.lastIndex += 1
            continue
          }
          ranges.push(mark.range(m.index, m.index + m[0].length))
          if (global.lastIndex === m.index) global.lastIndex += 1
        }
        return Decoration.set(ranges, true)
      }
    },
    { decorations: (value: { decorations: unknown }) => value.decorations as never },
  )
}
