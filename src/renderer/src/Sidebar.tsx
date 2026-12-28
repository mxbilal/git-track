import { Button } from '@astryxdesign/core/Button'
import { TextInput } from '@astryxdesign/core/TextInput'
import { BellDot, ChevronRight, CloudDownload, LayoutList, Moon, RefreshCw, Search, Settings, Sun } from 'lucide-react'
import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import type { AppState } from '../../shared/types'
import { finds, grouped, type Item, itemsOf } from './overview'
import { shortState } from './time'

export type View = 'all' | 'needs' | { project: string }

interface Props {
  state: AppState
  view: View
  query: string
  onQuery: (query: string) => void
  onView: (view: View) => void
  onSettings: () => void
  onCheckOnline: () => void
}

const NO_GIT = 'Not in Git'

export function Sidebar({ state, view, query, onQuery, onView, onSettings, onCheckOnline }: Props) {
  const dark = useDark()
  const [closed, setClosed] = useState<string[]>(readClosed)
  const search = useRef<HTMLDivElement>(null)
  const items = itemsOf(state)
  const shown = items.filter((i) => finds(i, query))
  const loose = shown.filter((i) => !i.p.git)
  const groups: [string, Item[]][] = [...grouped(shown.filter((i) => i.p.git)), ...(loose.length ? [[NO_GIT, loose] as [string, Item[]]] : [])]
  const count = items.filter((i) => i.needs.length).length
  const open = typeof view === 'object' ? view.project : null

  useEffect(() => {
    const focus = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() !== 'f' || !(e.metaKey || e.ctrlKey)) return
      e.preventDefault()
      search.current?.querySelector('input')?.focus()
    }
    window.addEventListener('keydown', focus)
    return () => window.removeEventListener('keydown', focus)
  }, [])

  const toggle = (title: string) => {
    const next = closed.includes(title) ? closed.filter((t) => t !== title) : [...closed, title]
    localStorage.setItem('closed', JSON.stringify(next))
    setClosed(next)
  }

  return (
    <nav className="sidebar" aria-label="Projects">
      <div className="sidebar-top">
        <div ref={search}>
          <TextInput label="Find a project" isLabelHidden placeholder="Find a project" type="search" startIcon={Search} value={query} onChange={onQuery} width="100%" />
        </div>
        <div>
          <button type="button" className="row row-main" aria-current={view === 'all' ? 'page' : undefined} onClick={() => onView('all')}>
            <LayoutList size={16} strokeWidth={1.75} /><span className="row-name">All projects</span><span className="row-state">{items.length}</span>
          </button>
          <button type="button" className="row row-main" aria-current={view === 'needs' ? 'page' : undefined} onClick={() => onView('needs')}>
            <BellDot size={16} strokeWidth={1.75} /><span className="row-name">Needs you</span>{count > 0 && <span className="count">{count}</span>}
          </button>
        </div>
      </div>
      <div className="sidebar-list">
        {groups.map(([title, list]) => {
          const isOpen = query.trim() !== '' || !closed.includes(title)
          return (
            <section key={title}>
              <h2>
                <button type="button" className="group" aria-expanded={isOpen} onClick={() => toggle(title)}>
                  <ChevronRight size={14} strokeWidth={2} /><span className="row-name">{title}</span>{!isOpen && <span className="row-state">{list.length}</span>}
                </button>
              </h2>
              {isOpen && list.map((i) => <Row key={i.p.id} item={i} isOpen={i.p.id === open} onOpen={() => onView({ project: i.p.id })} />)}
            </section>
          )
        })}
        {shown.length === 0 && (
          <p className="quiet sidebar-empty">{query ? 'No project fits that.' : state.scanning ? 'Looking for projects…' : 'No projects found in your folders.'}</p>
        )}
      </div>
      <div className="sidebar-bottom">
        <Button label="Check online" size="sm" variant="secondary" icon={<CloudDownload size={15} />} isLoading={state.checking.length > 0} onClick={onCheckOnline} tooltip="Get the latest branches for every project. Your files are not touched." />
        <span className="grow" />
        <Button label="Refresh" size="sm" variant="ghost" isIconOnly icon={<RefreshCw size={15} />} isLoading={state.scanning} onClick={() => void window.gitTrack.refresh()} />
        <Button label={dark ? 'Light look' : 'Dark look'} size="sm" variant="ghost" isIconOnly icon={dark ? <Sun size={15} /> : <Moon size={15} />} onClick={() => void window.gitTrack.setSettings({ look: dark ? 'light' : 'dark' })} />
        <Button label="Settings" size="sm" variant="ghost" isIconOnly icon={<Settings size={15} />} onClick={onSettings} />
      </div>
    </nav>
  )
}

function Row({ item, isOpen, onOpen }: { item: Item; isOpen: boolean; onOpen: () => void }) {
  return (
    <button type="button" className="row row-project" data-level={item.p.git ? item.level : 'none'} aria-current={isOpen ? 'page' : undefined} title={item.needs.join('\n') || undefined} onClick={onOpen}>
      <span className="dot" />
      <span className="row-name">{item.p.name}</span>
      {item.p.git && <span className="row-state">{shortState(item.p, item.release)}</span>}
    </button>
  )
}

function readClosed(): string[] {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem('closed') ?? 'null')
    if (Array.isArray(saved)) return saved.filter((t): t is string => typeof t === 'string')
  } catch {
    // An unreadable value only means the usual start.
  }
  return [NO_GIT]
}

const darkMode = window.matchMedia('(prefers-color-scheme: dark)')
const watchDark = (changed: () => void) => {
  darkMode.addEventListener('change', changed)
  return () => darkMode.removeEventListener('change', changed)
}
const useDark = () => useSyncExternalStore(watchDark, () => darkMode.matches)
