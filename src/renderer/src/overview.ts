import type { AppState, ProjectSize, ProjectSnapshot, ReleaseSummary } from '../../shared/types'

const DAY = 86_400_000

/** One project with everything the lists show about it. */
export interface Item {
  p: ProjectSnapshot
  group: string
  size: ProjectSize | undefined
  release: ReleaseSummary | undefined
  language: string | null
  level: 'serious' | 'needs' | 'calm'
  needs: string[]
  recentCommits: number
}

export type FilterId = 'all' | 'needs' | 'only-here' | 'not-pushed' | 'changed' | 'waiting' | 'quiet' | 'no-git'
export type SortId = 'recent' | 'name' | 'size' | 'activity' | 'urgent'

export const FILTERS: { id: FilterId; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'needs', label: 'Needs you' },
  { id: 'not-pushed', label: 'Not pushed' },
  { id: 'changed', label: 'Not committed' },
  { id: 'waiting', label: 'Waiting' },
  { id: 'only-here', label: 'No online copy' },
  { id: 'quiet', label: 'Quiet' },
  { id: 'no-git', label: 'Not in Git' }
]

export const SORTS: { value: SortId; label: string }[] = [
  { value: 'recent', label: 'Latest work' },
  { value: 'urgent', label: 'Most urgent' },
  { value: 'activity', label: 'Most active' },
  { value: 'size', label: 'Largest' },
  { value: 'name', label: 'Name' }
]

export function itemsOf(state: AppState): Item[] {
  const { folders, projects: choices } = state.settings
  return state.projects
    .filter((p) => !choices[p.id]?.hidden)
    .map((p) => {
      const needs = state.attention.filter((a) => a.projectId === p.id)
      const size = state.sizes[p.id]
      return {
        p, size,
        group: groupOf(p, folders),
        release: state.summaries[p.id],
        language: mainLanguage(size),
        level: needs.some((a) => a.serious) ? 'serious' : needs.length ? 'needs' : 'calm',
        needs: needs.map((a) => a.text),
        recentCommits: lastWeeks(p, 12).reduce((sum, w) => sum + w.mine + w.others, 0)
      }
    })
}

/** Styles and markup only name a project that has no other code. */
export function mainLanguage(size: ProjectSize | undefined): string | null {
  const names = size?.languages.map((l) => l.name) ?? []
  return names.find((n) => n !== 'CSS' && n !== 'HTML') ?? names[0] ?? null
}

function groupOf(p: ProjectSnapshot, folders: string[]): string {
  const root = p.folder.split(/[\\/]/).filter(Boolean).at(-1) ?? p.folder
  const inside = p.group.split('/').map((s) => s.trim()).filter(Boolean).join(' / ')
  return inside ? (folders.length > 1 ? `${root} / ${inside}` : inside) : root
}

export function matches(item: Item, filter: FilterId, quietDays: number, now = Date.now()): boolean {
  const { p } = item
  switch (filter) {
    case 'all': return true
    case 'needs': return item.needs.length > 0
    case 'only-here': return p.git && !p.error && !p.hasRemote
    case 'not-pushed': return p.notPushed > 0
    case 'changed': return p.fileCount > 0
    case 'waiting': return (item.release?.waiting ?? 0) > 0
    case 'quiet': return p.lastActivity !== null && now - p.lastActivity >= quietDays * DAY
    case 'no-git': return !p.git
  }
}

export function finds(item: Item, query: string): boolean {
  const text = `${item.group}/${item.p.name} ${item.language ?? ''}`.toLowerCase()
  return query.toLowerCase().split(/\s+/).every((word) => text.includes(word))
}

const LEVELS = { serious: 0, needs: 1, calm: 2 }
const COMPARE: Record<SortId, (a: Item, b: Item) => number> = {
  name: () => 0,
  recent: (a, b) => (b.p.lastActivity ?? 0) - (a.p.lastActivity ?? 0),
  size: (a, b) => (b.size?.total ?? -1) - (a.size?.total ?? -1),
  activity: (a, b) => b.recentCommits - a.recentCommits,
  // Work that could be lost comes before folders that are simply not in Git.
  urgent: (a, b) => Number(b.p.git && b.needs.length > 0) - Number(a.p.git && a.needs.length > 0) || LEVELS[a.level] - LEVELS[b.level] || b.needs.length - a.needs.length
}

export function sorted(items: Item[], sort: SortId, reversed: boolean): Item[] {
  const way = reversed ? -1 : 1
  return [...items].sort((a, b) => way * (COMPARE[sort](a, b) || a.p.name.localeCompare(b.p.name)))
}

export function grouped(items: Item[]): [string, Item[]][] {
  const groups = new Map<string, Item[]>()
  for (const i of [...items].sort((a, b) => a.group.localeCompare(b.group) || a.p.name.localeCompare(b.p.name)))
    groups.set(i.group, [...(groups.get(i.group) ?? []), i])
  return [...groups]
}

export interface Week {
  mine: number
  others: number
}

export function lastWeeks(p: ProjectSnapshot, count: number): Week[] {
  const { mine, others } = p.activity
  return mine.slice(-count).map((m, i, all) => ({ mine: m, others: others[others.length - all.length + i] ?? 0 }))
}

export function myWeeks(items: Item[]): Week[] {
  const length = Math.max(0, ...items.map((i) => i.p.activity.mine.length))
  return Array.from({ length }, (_, w) => ({ mine: items.reduce((sum, i) => sum + (i.p.activity.mine[w] ?? 0), 0), others: 0 }))
}

export function bytes(n: number): string {
  if (n < 1000) return `${n} B`
  const units = ['KB', 'MB', 'GB', 'TB']
  let value = n
  let unit = -1
  do {
    value /= 1000
    unit++
  } while (value >= 999.5 && unit < units.length - 1)
  return `${value < 9.95 && unit > 0 ? value.toFixed(1) : Math.round(value)} ${units[unit]}`
}
