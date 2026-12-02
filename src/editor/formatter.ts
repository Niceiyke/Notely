export type FormatterParser = 'json' | 'babel' | 'typescript' | 'markdown' | 'css' | 'html'

export function parserForFile(name: string): FormatterParser | null {
  if (/\.json$/i.test(name)) return 'json'
  if (/\.(ts|tsx)$/i.test(name)) return 'typescript'
  if (/\.(js|jsx)$/i.test(name)) return 'babel'
  if (/\.md$/i.test(name)) return 'markdown'
  if (/\.(css|scss)$/i.test(name)) return 'css'
  if (/\.html?$/i.test(name)) return 'html'
  return null
}

// Lazy-load Prettier standalone plus only the plugins needed for the target
// parser, so the initial bundle excludes the full formatter. Supports JSON,
// JavaScript/TypeScript (babel+typescript+estree), Markdown, CSS (postcss),
// and HTML. Resolves via dynamic import() for a separate formatter chunk.
export async function formatWithPrettier(content: string, name: string): Promise<string> {
  const parser = parserForFile(name)
  if (!parser) throw new Error('Formatting supports JSON, JavaScript, TypeScript, CSS, HTML, and Markdown')
  const [{ format }, ...plugins] = await Promise.all([
    import('prettier/standalone'),
    import('prettier/plugins/estree'),
    ...(parser === 'babel' || parser === 'typescript' || parser === 'json'
      ? [import('prettier/plugins/babel'), import('prettier/plugins/typescript')]
      : []),
    ...(parser === 'markdown' ? [import('prettier/plugins/markdown')] : []),
    ...(parser === 'css' ? [import('prettier/plugins/postcss')] : []),
    ...(parser === 'html' ? [import('prettier/plugins/html')] : []),
  ])
  return format(content, {
    parser,
    plugins,
    semi: true,
    singleQuote: true,
  })
}
