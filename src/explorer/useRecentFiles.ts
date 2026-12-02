import { useState } from 'react'

export function useRecentFiles() {
  const [recentFiles, setRecentFiles] = useState<string[]>(() => {
    try {
      const saved = JSON.parse(localStorage.getItem('notely-recent-files') || '[]')
      return Array.isArray(saved) ? saved.filter((path): path is string => typeof path === 'string').slice(0, 8) : []
    } catch {
      return []
    }
  })
  const [recentOpen, setRecentOpen] = useState(false)

  const rememberFile = (path: string) => {
    setRecentFiles((current) => {
      const next = [path, ...current.filter((item) => item !== path)].slice(0, 8)
      localStorage.setItem('notely-recent-files', JSON.stringify(next))
      return next
    })
  }

  return { recentFiles, setRecentFiles, recentOpen, setRecentOpen, rememberFile }
}
