import { Component, useEffect, useState, type ReactNode } from 'react'
import { Editor } from './editor/Editor'
import { Toaster, toast } from './editor/toast'
import { Home } from './home/Home'
import { SourceWorkspace } from './source/SourceWorkspace'
import { loadProject, requestPersistence } from './store/idb'
import { flushSave, useProject } from './store/project'
import { useUI } from './store/ui'

/** Hash routing keeps the app fully static: #/ is home, #/p/<id> opens a project. */
function useRoute() {
  const [hash, setHash] = useState(location.hash)
  useEffect(() => {
    const on = () => setHash(location.hash)
    window.addEventListener('hashchange', on)
    return () => window.removeEventListener('hashchange', on)
  }, [])
  const m = hash.match(/^#\/p\/([\w-]+)/)
  if (m) return { name: 'editor' as const, id: m[1] }
  // #/source: existing project mode, editing a real folder through the local engine
  if (/^#\/source\b/.test(hash)) return { name: 'source' as const }
  return { name: 'home' as const }
}

export default function App() {
  const route = useRoute()
  const doc = useProject((s) => s.doc)
  const [missing, setMissing] = useState(false)

  useEffect(() => {
    requestPersistence()
  }, [])

  useEffect(() => {
    if (route.name !== 'editor') {
      if (useProject.getState().doc) useProject.getState().close()
      return
    }
    if (doc?.id === route.id) return
    setMissing(false)
    loadProject(route.id)
      .then((p) => {
        if (!p) return setMissing(true)
        useUI.getState().set({ pageId: p.pages[0]?.id ?? null, selection: [], breakpoint: 'desktop', timelineOpen: false, playhead: 0, dialog: null })
        useProject.getState().load(p)
      })
      .catch((e) => {
        toast(String(e), 'error')
        setMissing(true)
      })
  }, [route.name, route.name === 'editor' ? route.id : null]) // eslint-disable-line react-hooks/exhaustive-deps

  const goHome = async () => {
    await flushSave()
    location.hash = '#/'
  }

  return (
    <ErrorBoundary>
      {route.name === 'home' && <Home open={(id) => (location.hash = `#/p/${id}`)} />}
      {route.name === 'source' && <SourceWorkspace onHome={() => (location.hash = '#/')} />}
      {route.name === 'editor' && missing && (
        <div className="center-msg">
          <p>That project isn't saved in this browser.</p>
          <button className="btn" onClick={goHome}>
            Back to projects
          </button>
        </div>
      )}
      {route.name === 'editor' && doc && doc.id === route.id && <Editor onHome={goHome} />}
      <Toaster />
    </ErrorBoundary>
  )
}

class ErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null }
  static getDerivedStateFromError(error: Error) {
    return { error }
  }
  componentDidCatch(error: Error) {
    console.error('[craken]', error)
    flushSave()
  }
  render() {
    if (!this.state.error) return this.props.children
    return (
      <div className="center-msg" role="alert">
        <p>Something broke. Your work up to the last change is saved on this device.</p>
        <code>{this.state.error.message}</code>
        <button className="btn" onClick={() => location.reload()}>
          Reload
        </button>
      </div>
    )
  }
}
