import { useEffect, useState } from 'react'

export function useSettings() {
  const [dark, setDark] = useState(true)
  const [wrap, setWrap] = useState(true)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [cloudOpen, setCloudOpen] = useState(false)
  const [fontSize, setFontSize] = useState(() => Number(localStorage.getItem('notely-font-size') || 13))
  const [tabSize, setTabSize] = useState(() => Number(localStorage.getItem('notely-tab-size') || 2))

  useEffect(() => {
    localStorage.setItem('notely-font-size', String(fontSize))
    localStorage.setItem('notely-tab-size', String(tabSize))
  }, [fontSize, tabSize])

  return { dark, setDark, wrap, setWrap, settingsOpen, setSettingsOpen, cloudOpen, setCloudOpen, fontSize, setFontSize, tabSize, setTabSize }
}
