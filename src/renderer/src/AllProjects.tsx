import { Button } from '@astryxdesign/core/Button'
import { Selector } from '@astryxdesign/core/Selector'
import { ArrowDown, ArrowUp, ExternalLink, Folder, LayoutGrid, List, X } from 'lucide-react'
import type { CSSProperties, ReactNode } from 'react'
import { plural } from '../../shared/notes'
import type { AppState } from '../../shared/types'
import { Bars, Spark } from './Bars'
import { Disk } from './Disk'
import { MiniTrack } from './MiniTrack'
import { glide } from './motion'
import { bytes, FILTERS, finds, itemsOf, lastWeeks, matches, myWeeks, type FilterId, type Item, sorted, type SortId, SORTS } from './overview'
import { ago, shortState } from './time'
import { useSaved } from './useSaved'

const EVERY = 'every'

export function AllProjects({ state, query, onClearQuery, onOpen }: {
  state: AppState
  query: string
  onClearQuery: () => void
  onOpen: (id: string) => void
}) {
  const [filter, setFilter] = useSaved<FilterId>('filter', 'all', FILTERS.map((f) => f.id))
  const [sort, setSort] = useSaved<SortId>('sort', 'recent', SORTS.map((s) => s.value))
  const [reversed, setReversed] = useSaved<'yes' | 'no'>('reversed', 'no', ['yes', 'no'])
  const [view, setView] = useSaved<'list' | 'cards'>('view', 'list', ['list', 'cards'])
  const [group, setGroup] = useSaved<string>('group', EVERY)
  const [language, setLanguage] = useSaved<string>('language', EVERY)

  const items = itemsOf(state)
  const groups = unique(items.map((i) => i.group))
  const languages = unique(items.flatMap((i) => i.language ?? []))
  // A saved choice may be gone by now, such as a folder that was removed.
  const inGroup = groups.includes(group) ? group : EVERY
  const inLanguage = languages.includes(language) ? language : EVERY
  const quiet = state.settings.quietDays
  const base = items.filter((i) => (inGroup === EVERY || i.group === inGroup) && (inLanguage === EVERY || i.language === inLanguage) && finds(i, query))
  const shown = sorted(base.filter((i) => matches(i, filter, quiet)), sort, reversed === 'yes')
  const narrowed = filter !== 'all' || inGroup !== EVERY || inLanguage !== EVERY || query.trim() !== ''

  const sortBy = (id: SortId) => glide('rows', () => {
    setReversed(id === sort && reversed === 'no' ? 'yes' : 'no')
    setSort(id)
  })
  const clear = () => glide('rows', () => {
    setFilter('all')
    setGroup(EVERY)
    setLanguage(EVERY)
    onClearQuery()
  })

  return (
    <div className="content content-wide">
      <header className="page-head"><h1>All projects</h1></header>
      <Summary items={items} state={state} />

      <div className="filters" role="group" aria-label="Filter projects">
        {FILTERS.map(({ id, label }) => {
          const count = base.filter((i) => matches(i, id, quiet)).length
          if (count === 0 && id !== 'all' && id !== filter) return null
          return (
            <button key={id} type="button" className="chip" aria-pressed={filter === id} onClick={() => glide('rows', () => setFilter(filter === id ? 'all' : id))}>
              {label} <span>{count}</span>
            </button>
          )
        })}
      </div>
      <div className="arrange">
        <Selector label="Folder" isLabelHidden size="sm" options={[{ value: EVERY, label: 'Every folder' }, ...groups.map(same)]} value={inGroup} onChange={(v) => glide('rows', () => setGroup(v))} />
        {languages.length > 1 && <Selector label="Language" isLabelHidden size="sm" options={[{ value: EVERY, label: 'Every language' }, ...languages.map(same)]} value={inLanguage} onChange={(v) => glide('rows', () => setLanguage(v))} />}
        <Selector label="Sort by" isLabelHidden size="sm" options={SORTS} value={sort} onChange={(v) => glide('rows', () => { setSort(v as SortId); setReversed('no') })} />
        {narrowed && <Button label="Clear" size="sm" variant="ghost" icon={<X size={15} />} onClick={clear} />}
        <span className="grow" />
        <span className="quiet" aria-live="polite">{narrowed ? `${shown.length} of ${items.length}` : plural(items.length, 'project')}</span>
        <span className="switch" role="group" aria-label="Layout">
          <button type="button" aria-label="List" title="List" aria-pressed={view === 'list'} onClick={() => glide('view', () => setView('list'))}><List size={16} strokeWidth={1.75} /></button>
          <button type="button" aria-label="Cards" title="Cards" aria-pressed={view === 'cards'} onClick={() => glide('view', () => setView('cards'))}><LayoutGrid size={16} strokeWidth={1.75} /></button>
        </span>
      </div>

      {shown.length === 0 ? (
        <div className="empty">
          <p className="lead">{items.length === 0 ? (state.scanning ? 'Looking for projects…' : 'No projects found in your folders.') : 'No project fits these filters.'}</p>
          {narrowed && <Button label="Show all projects" size="sm" onClick={clear} />}
        </div>
      ) : view === 'list' ? (
        <table className="projects">
          <thead>
            <tr>
              <Head id="name" sort={sort} reversed={reversed} onSort={sortBy}>Project</Head>
              <th scope="col" className="col-track">Track</th>
              <Head id="urgent" sort={sort} reversed={reversed} onSort={sortBy} className="col-state">State</Head>
              <Head id="activity" sort={sort} reversed={reversed} onSort={sortBy} className="col-spark">12 weeks</Head>
              <Head id="size" sort={sort} reversed={reversed} onSort={sortBy} className="col-size">Size</Head>
              <Head id="recent" sort={sort} reversed={reversed} onSort={sortBy} className="col-date">Last work</Head>
            </tr>
          </thead>
          <tbody>
            {shown.map((i) => (
              <tr key={i.p.id} className="project" style={moving(i)} onClick={() => onOpen(i.p.id)}>
                <td>
                  <Name item={i} onOpen={onOpen} />
                  <span className="where">{[i.group, i.language].filter(Boolean).join(', ')}</span>
                </td>
                <td className="col-track"><Line item={i} state={state} /></td>
                <td className="col-state"><State item={i} /></td>
                <td className="col-spark">{i.p.git && <Spark weeks={lastWeeks(i.p, 12)} />}</td>
                <td className="col-size"><Size item={i} /></td>
                <td className="col-date"><span className="when">{i.p.lastActivity ? ago(i.p.lastActivity) : ''}</span><Tools item={i} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <ul className="cards">
          {shown.map((i) => (
            <li key={i.p.id} className="project card" style={moving(i)} onClick={() => onOpen(i.p.id)}>
              <div className="card-head">
                <Name item={i} onOpen={onOpen} />
                <Tools item={i} />
                <span className="where">{i.group}</span>
              </div>
              <Line item={i} state={state} />
              <State item={i} />
              {i.p.git ? <Spark weeks={lastWeeks(i.p, 26)} /> : <span className="spark" />}
              <div className="card-foot">
                <span>{i.language ?? ''}</span>
                <Size item={i} />
                <span>{i.p.lastActivity ? ago(i.p.lastActivity) : ''}</span>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

function Summary({ items, state }: { items: Item[]; state: AppState }) {
  const weeks = myWeeks(items)
  const count = (from: number, to?: number) => weeks.slice(from, to).reduce((sum, w) => sum + w.mine, 0)
  const now = count(-4)
  const before = count(-8, -4)
  const sizes = items.flatMap((i) => i.size ?? [])
  const parts = { files: add(sizes.map((s) => s.files)), git: add(sizes.map((s) => s.git)), made: add(sizes.map((s) => s.made)) }
  const total = parts.files + parts.git + parts.made
  const { measuring } = state
  return (
    <section className="summary" aria-label="Summary">
      <div>
        <h2>Your commits</h2>
        <p className="figure">{now.toLocaleString('en')} <span>in the last 4 weeks, {before.toLocaleString('en')} in the 4 before</span></p>
        <Bars weeks={weeks} label="Your commits in every project, week by week" />
      </div>
      <div>
        <h2>On this disk</h2>
        <p className="figure">{total ? bytes(total) : '–'} <span>{measuring ? `measuring ${Math.min(measuring.done + 1, measuring.total)} of ${measuring.total}` : `in ${plural(sizes.length, 'project')}`}</span></p>
        {total > 0 && <Disk size={parts} />}
      </div>
    </section>
  )
}

function Head({ id, sort, reversed, onSort, className, children }: {
  id: SortId; sort: SortId; reversed: 'yes' | 'no'; onSort: (id: SortId) => void; className?: string; children: ReactNode
}) {
  const on = sort === id
  // Names go up from A; everything else starts with the most.
  const up = (id === 'name') !== (reversed === 'yes')
  return (
    <th scope="col" className={className} aria-sort={on ? (up ? 'ascending' : 'descending') : undefined}>
      <button type="button" onClick={() => onSort(id)}>{children}{on && (up ? <ArrowUp size={13} /> : <ArrowDown size={13} />)}</button>
    </th>
  )
}

function Name({ item: { p }, onOpen }: { item: Item; onOpen: (id: string) => void }) {
  return (
    <button type="button" className="name" onClick={(e) => { e.stopPropagation(); onOpen(p.id) }}>
      <span data-name={p.id}>{p.name}</span>
    </button>
  )
}

function Line({ item, state }: { item: Item; state: AppState }) {
  return <MiniTrack item={item} stages={!!state.settings.projects[item.p.id]?.stages} checking={state.checking.includes(item.p.id)} />
}

function State({ item }: { item: Item }) {
  const { p } = item
  const calm = p.git && !p.error && p.hasRemote && !p.notPushed && !p.fileCount && !item.release?.waiting
  return <span className="state" data-level={calm ? 'calm' : item.level} title={item.needs.join('\n') || undefined}>{calm ? 'All saved' : shortState(p, item.release)}</span>
}

function Size({ item: { size } }: { item: Item }) {
  if (!size) return <span className="quiet">–</span>
  return <span title={`${bytes(size.files)} your files, ${bytes(size.git)} Git history, ${bytes(size.made)} packages and builds`}>{bytes(size.total)}</span>
}

function Tools({ item: { p } }: { item: Item }) {
  return (
    <span className="tools" onClick={(e) => e.stopPropagation()}>
      <button type="button" aria-label={`Open the folder of ${p.name}`} title="Open folder" onClick={() => void window.gitTrack.openFolder(p.id)}><Folder size={15} strokeWidth={1.75} /></button>
      {p.webUrl && <button type="button" aria-label={`Open ${p.name} online`} title="Open online" onClick={() => void window.gitTrack.openWeb(p.id)}><ExternalLink size={15} strokeWidth={1.75} /></button>}
    </span>
  )
}

const add = (numbers: number[]) => numbers.reduce((a, b) => a + b, 0)
const same = (value: string) => ({ value, label: value })
const unique = (list: string[]) => [...new Set(list)].sort((a, b) => a.localeCompare(b))
/** A steady name for each project, so the browser can move it when the order changes. */
const moving = (i: Item) => ({ '--glide': `p${[...i.p.id].reduce((h, c) => (Math.imul(h, 31) + c.charCodeAt(0)) >>> 0, 7).toString(36)}` }) as CSSProperties
