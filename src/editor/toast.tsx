import { useEffect } from 'react'
import { create } from 'zustand'

interface Toast {
  id: number
  text: string
  tone: 'info' | 'error' | 'ok'
}

const useToasts = create<{ items: Toast[] }>(() => ({ items: [] }))
let n = 0

export function toast(text: string, tone: Toast['tone'] = 'info') {
  const id = ++n
  useToasts.setState((s) => ({ items: [...s.items.slice(-3), { id, text, tone }] }))
  setTimeout(() => useToasts.setState((s) => ({ items: s.items.filter((t) => t.id !== id) })), tone === 'error' ? 7000 : 3200)
}

export function Toaster() {
  const items = useToasts((s) => s.items)
  useEffect(() => {
    const onErr = (e: PromiseRejectionEvent) => toast(e.reason instanceof Error ? e.reason.message : 'Something went wrong', 'error')
    window.addEventListener('unhandledrejection', onErr)
    return () => window.removeEventListener('unhandledrejection', onErr)
  }, [])
  return (
    <div className="toasts" role="status" aria-live="polite">
      {items.map((t) => (
        <div key={t.id} className={`toast toast-${t.tone}`}>
          {t.text}
        </div>
      ))}
    </div>
  )
}
