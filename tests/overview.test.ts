import { describe, expect, it } from 'vitest'
import { bytes, finds, grouped, itemsOf, lastWeeks, matches, myWeeks, sorted } from '../src/renderer/src/overview'
import { DEFAULTS } from '../src/shared/settings'
import type { AppState, ProjectSize, ProjectSnapshot } from '../src/shared/types'

const DAY = 86_400_000
const now = Date.now()
const project = (name: string, over: Partial<ProjectSnapshot> = {}): ProjectSnapshot => ({
  id: `/work/${name}`, name, folder: '/work', group: '', git: true, error: null, branch: 'main', webUrl: null, hasRemote: true,
  lastFetch: null, lastActivity: now - DAY, files: [], fileCount: 0, filesChangedAt: null, otherWorktrees: [], stashes: 0,
  branches: [], notPushed: 0, oldestNotPushed: null, recent: [], activity: { mine: [0, 0, 1], others: [5, 0, 0] }, commits: 1,
  firstCommit: null, suggested: null, scannedAt: now, ...over
})
const size = (total: number, ...languages: string[]): ProjectSize => ({
  total, files: total, git: 0, made: 0, fileCount: 1, languages: languages.map((name) => ({ name, bytes: 1 })), at: now
})
const state = (projects: ProjectSnapshot[], over: Partial<AppState> = {}): AppState => ({
  settings: { ...DEFAULTS, folders: ['/work'] }, projects, summaries: {}, attention: [], sizes: {}, measuring: null, scanning: false,
  checking: [], gitMissing: false, reminderShown: null, version: '1', platform: 'test', ...over
})

describe('all projects', () => {
  const items = itemsOf(state(
    [
      project('b', { notPushed: 2, group: 'clients' }), project('a', { lastActivity: now - 40 * DAY }),
      project('c', { git: false, hasRemote: false, lastActivity: null }), project('d', { hasRemote: false, fileCount: 3 })
    ],
    {
      sizes: { '/work/b': size(10, 'CSS', 'TypeScript'), '/work/d': size(900, 'HTML') },
      attention: [
        { id: '1', projectId: '/work/c', project: 'c', kind: 'no-git', serious: true, text: 'x' },
        { id: '2', projectId: '/work/b', project: 'b', kind: 'not-pushed', serious: false, text: 'y' }
      ]
    }
  ))
  const names = (list: typeof items) => list.map((i) => i.p.name).join('')
  const only = (filter: Parameters<typeof matches>[1]) => names(items.filter((i) => matches(i, filter, 30)))

  it('filters by what is going on', () => {
    expect(only('needs')).toBe('bc')
    expect(only('not-pushed')).toBe('b')
    expect(only('changed')).toBe('d')
    expect(only('only-here')).toBe('d')
    expect(only('no-git')).toBe('c')
    expect(only('quiet')).toBe('a')
  })
  it('sorts, with projects that have no answer yet at the end', () => {
    expect(names(sorted(items, 'name', false))).toBe('abcd')
    expect(names(sorted(items, 'name', true))).toBe('dcba')
    expect(names(sorted(items, 'size', false))).toBe('dbac')
    expect(names(sorted(items, 'recent', false))).toBe('bdac')
    expect(names(sorted(items, 'urgent', false))).toBe('bcad')
  })
  it('names the main language after code, not styles', () =>
    expect(items.map((i) => i.language)).toEqual(['TypeScript', null, null, 'HTML']))
  it('searches names, folders and languages', () => {
    expect(names(items.filter((i) => finds(i, 'client type')))).toBe('b')
    expect(names(items.filter((i) => finds(i, '')))).toBe('bacd')
    expect(grouped(items).map(([g]) => g)).toEqual(['clients', 'work'])
  })
  it('leaves hidden projects out', () =>
    expect(itemsOf(state([project('a')], { settings: { ...DEFAULTS, folders: ['/work'], projects: { '/work/a': { hidden: true } } } }))).toEqual([]))
  it('adds up weeks', () => {
    expect(lastWeeks(items[0].p, 2)).toEqual([{ mine: 0, others: 0 }, { mine: 1, others: 0 }])
    expect(myWeeks(items).map((w) => w.mine)).toEqual([0, 0, 4])
  })
  it('writes sizes in plain units', () =>
    expect([0, 999, 1500, 9_960_000, 999_700_000, 34_200_000_000].map(bytes)).toEqual(['0 B', '999 B', '2 KB', '10 MB', '1.0 GB', '34 GB']))
})
