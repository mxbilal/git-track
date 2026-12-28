import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { AppState, FetchResult } from '../../shared/types'
import { AllProjects } from './AllProjects'
import { carry, glide } from './motion'
import { NeedsYou } from './NeedsYou'
import { ProjectPage } from './ProjectPage'
import { SettingsDialog } from './SettingsDialog'
import { Sidebar, type View } from './Sidebar'
import { Welcome } from './Welcome'

export function App() {
  const [state, setState] = useState<AppState | null>(null)
  const [view, setView] = useState<View>('all')
  const [query, setQuery] = useState('')
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [failures, setFailures] = useState<Record<string, string>>({})
  const page = useRef<HTMLElement>(null)
  const listScroll = useRef(0)
  const from = useRef<View>('all')

  useEffect(() => {
    void window.gitTrack.state().then(setState)
    void window.gitTrack.startProject().then((id) => id && setView({ project: id }))
    const stopState = window.gitTrack.onState(setState)
    const stopOpen = window.gitTrack.onOpenProject((id) => setView(id ? { project: id } : 'needs'))
    return () => {
      stopState()
      stopOpen()
    }
  }, [])
  useLayoutEffect(() => {
    // The list comes back where it was left. (Newer Chromium returns a promise here, hence the void.)
    void page.current?.scrollTo(0, view === 'all' ? listScroll.current : 0)
  }, [view])

  if (!state) return null

  const go = (next: View) => {
    if (view === 'all') listScroll.current = page.current?.scrollTop ?? 0
    if (typeof next === 'object' && typeof view === 'string') {
      from.current = view
      carry(next.project)
    }
    const leaving = typeof view === 'object' && typeof next === 'string' ? view.project : null
    glide('page', () => setView(next), () => leaving && carry(leaving))
  }

  const checkOnline = async (id?: string) => {
    const results: FetchResult[] = await window.gitTrack.checkOnline(id)
    setFailures((old) => {
      const next = { ...old }
      for (const r of results) {
        if (r.ok) delete next[r.id]
        else next[r.id] = r.message ?? 'Could not check online.'
      }
      return next
    })
  }

  if (state.settings.folders.length === 0 || state.gitMissing)
    return <Welcome gitMissing={state.gitMissing} />

  const project = typeof view === 'object' ? state.projects.find((p) => p.id === view.project) : undefined
  return (
    <div className="app">
      <Sidebar state={state} view={view} query={query} onQuery={setQuery} onView={go} onSettings={() => setSettingsOpen(true)} onCheckOnline={() => void checkOnline()} />
      <main className="page" ref={page}>
        {project ? (
          <ProjectPage
            key={project.id}
            project={project}
            state={state}
            failure={failures[project.id] ?? null}
            onCheckOnline={() => void checkOnline(project.id)}
            backLabel={from.current === 'needs' ? 'Needs you' : 'All projects'}
            onBack={() => go(from.current)}
          />
        ) : view === 'needs' ? (
          <NeedsYou state={state} failures={failures} onOpen={(id) => go({ project: id })} />
        ) : (
          <AllProjects state={state} query={query} onClearQuery={() => setQuery('')} onOpen={(id) => go({ project: id })} />
        )}
      </main>
      <SettingsDialog state={state} isOpen={settingsOpen} onOpenChange={setSettingsOpen} />
    </div>
  )
}
