import { UpdaterPanel } from '../updater/UpdaterPanel'

export function SettingsPanel(props: {
  fontSize: number
  setFontSize: (v: number) => void
  tabSize: number
  setTabSize: (v: number) => void
  wrap: boolean
  setWrap: (v: boolean) => void
  installedVersion?: string
}) {
  const { fontSize, setFontSize, tabSize, setTabSize, wrap, setWrap, installedVersion = '0.1.0' } = props
  return (
    <aside className="settings-panel">
      <div className="settings-title">Editor settings</div>
      <label>Font size <output>{fontSize}px</output><input type="range" min="10" max="24" value={fontSize} onChange={(e) => setFontSize(Number(e.target.value))} /></label>
      <label>Tab size <select value={tabSize} onChange={(e) => setTabSize(Number(e.target.value))}><option value={2}>2 spaces</option><option value={4}>4 spaces</option><option value={8}>8 spaces</option></select></label>
      <label className="settings-check"><input type="checkbox" checked={wrap} onChange={(e) => setWrap(e.target.checked)} /> Word wrap</label>
      <UpdaterPanel installedVersion={installedVersion} />
    </aside>
  )
}
