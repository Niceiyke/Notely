import { useEffect } from 'react'
import { EditorView, keymap, lineNumbers, highlightActiveLine, drawSelection } from '@codemirror/view'
import { EditorState } from '@codemirror/state'
import { defaultKeymap, history, historyKeymap, indentWithTab } from '@codemirror/commands'
import { syntaxHighlighting, defaultHighlightStyle, indentOnInput, bracketMatching } from '@codemirror/language'
import { closeBrackets, closeBracketsKeymap } from '@codemirror/autocomplete'
import { oneDark } from '@codemirror/theme-one-dark'
import { languageFor } from './language'
import { searchHighlighter, type SearchRef } from './searchHighlight'
import type { DocumentTab } from './document'

export type EditorRefs = {
  editorRef: React.RefObject<HTMLDivElement | null>
  viewRef: React.MutableRefObject<EditorView | null>
  tabStatesRef: React.MutableRefObject<Map<number, EditorState>>
  tabScrollRef: React.MutableRefObject<Map<number, { left: number; top: number }>>
  activeIdRef: React.MutableRefObject<number>
}

export function buildExtensions(opts: {
  name: string
  content: string
  tabSize: number
  dark: boolean
  wrap: boolean
  fontSize: number
  searchRef: SearchRef
  onUpdate: (content: string) => void
  onCursor: (line: number, column: number) => void
}) {
  const { name, content, tabSize, dark, wrap, fontSize, searchRef, onUpdate, onCursor } = opts
  return [
    lineNumbers(),
    history(),
    drawSelection(),
    highlightActiveLine(),
    indentOnInput(),
    bracketMatching(),
    closeBrackets(),
    EditorState.tabSize.of(tabSize),
    syntaxHighlighting(defaultHighlightStyle),
    languageFor(name, content),
    searchHighlighter(searchRef),
    ...(dark ? [oneDark] : []),
    keymap.of([...defaultKeymap, ...historyKeymap, ...closeBracketsKeymap, indentWithTab]),
    ...(wrap ? [EditorView.lineWrapping] : []),
    EditorView.updateListener.of((update) => {
      if (update.docChanged) onUpdate(update.state.doc.toString())
      if (update.docChanged || update.selectionSet) {
        const position = update.state.selection.main.head
        const line = update.state.doc.lineAt(position)
        onCursor(line.number, position - line.from + 1)
      }
    }),
    EditorView.theme({
      '&': { height: '100%', fontSize: `${fontSize}px` },
      '.cm-scroller': { overflow: 'auto' },
      ...(wrap ? {} : { '.cm-content': { whiteSpace: 'pre' }, '.cm-line': { whiteSpace: 'pre' } }),
    }),
  ]
}

export function useEditorView(params: {
  refs: EditorRefs
  tabs: DocumentTab[]
  activeId: number
  active: DocumentTab
  dark: boolean
  wrap: boolean
  fontSize: number
  tabSize: number
  searchRef: SearchRef
  onUpdateContent: (content: string) => void
  onCursor: (line: number, column: number) => void
  onEditorError: (failed: boolean) => void
  onStatus: (status: string) => void
}) {
  const { refs, tabs, activeId, active, dark, wrap, fontSize, tabSize, searchRef, onUpdateContent, onCursor, onEditorError, onStatus } = params
  const { editorRef, viewRef, tabStatesRef, activeIdRef } = refs

  // Create the view once; swap cached per-tab EditorState on tab switch so
  // undo history is preserved and cursor/scroll are restored.
  useEffect(() => {
    if (!editorRef.current) return
    if (viewRef.current) return
    try {
      const first = tabs.find((tab) => tab.id === activeIdRef.current) ?? tabs[0]
      const fallback = first ?? { id: activeIdRef.current, name: 'Untitled.txt', content: '' }
      const state = EditorState.create({
        doc: fallback.content,
        extensions: buildExtensions({
          name: fallback.name,
          content: fallback.content,
          tabSize,
          dark,
          wrap,
          fontSize,
          searchRef,
          onUpdate: onUpdateContent,
          onCursor,
        }),
      })
      tabStatesRef.current.set(fallback.id, state)
      viewRef.current = new EditorView({ state, parent: editorRef.current })
      onEditorError(false)
    } catch (error) {
      console.error('CodeMirror failed to initialize:', error)
      onEditorError(true)
      onStatus('Basic editor mode')
    }
    return () => {
      viewRef.current?.destroy()
      viewRef.current = null
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Rebuild extensions when theme/wrap/font/tab settings change, keeping doc + history.
  useEffect(() => {
    const view = viewRef.current
    if (!view) return
    const current = tabs.find((tab) => tab.id === activeIdRef.current) ?? active
    if (!current) return
    const doc = view.state.doc.toString()
    const next = EditorState.create({
      doc,
      extensions: buildExtensions({
        name: current.name,
        content: doc,
        tabSize,
        dark,
        wrap,
        fontSize,
        searchRef,
        onUpdate: onUpdateContent,
        onCursor,
      }),
    })
    view.setState(next)
    tabStatesRef.current.set(current.id, view.state)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dark, wrap, fontSize, tabSize])

  // Switch cached EditorState when the active tab changes.
  useEffect(() => {
    const view = viewRef.current
    if (!view || !active) return
    const prevId = activeIdRef.current
    if (prevId !== active.id) {
      tabStatesRef.current.set(prevId, view.state)
      const scroller = view.scrollDOM
      if (scroller) refs.tabScrollRef.current.set(prevId, { left: scroller.scrollLeft, top: scroller.scrollTop })
    }
    let next = tabStatesRef.current.get(active.id)
    if (!next) {
      next = EditorState.create({
        doc: active.content,
        extensions: buildExtensions({
          name: active.name,
          content: active.content,
          tabSize,
          dark,
          wrap,
          fontSize,
          searchRef,
          onUpdate: onUpdateContent,
          onCursor,
        }),
      })
      tabStatesRef.current.set(active.id, next)
    } else if (next.doc.toString() !== active.content && next.doc.toString() !== view.state.doc.toString()) {
      // External content change (open/format); refresh doc while keeping history.
      next = EditorState.create({
        doc: active.content,
        extensions: buildExtensions({
          name: active.name,
          content: active.content,
          tabSize,
          dark,
          wrap,
          fontSize,
          searchRef,
          onUpdate: onUpdateContent,
          onCursor,
        }),
      })
      tabStatesRef.current.set(active.id, next)
    }
    if (view.state !== next) view.setState(next)
    const saved = refs.tabScrollRef.current.get(active.id)
    if (saved) {
      requestAnimationFrame(() => {
        const scroller = viewRef.current?.scrollDOM
        if (scroller) {
          scroller.scrollLeft = saved.left
          scroller.scrollTop = saved.top
        }
      })
    }
    const position = view.state.selection.main.head
    try {
      const line = view.state.doc.lineAt(position)
      onCursor(line.number, position - line.from + 1)
    } catch {
      /* empty doc */
    }
    activeIdRef.current = active.id
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeId])

  // Refresh search decorations whenever the query or options change.
  // Caller also triggers this; kept local for module cohesion when searchRef changes.
  useEffect(() => {
    viewRef.current?.dispatch({ effects: [] })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchRef.current.query, searchRef.current.options.caseSensitive, searchRef.current.options.regex, searchRef.current.options.wholeWord])
}
