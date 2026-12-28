import { describe, expect, it } from 'vitest'
import { dueReminder, reminderText, whatNeedsYou } from '../src/core/attention'
import { toMarkdown } from '../src/shared/notes'
import { DEFAULTS, readSettings } from '../src/shared/settings'
import type { Hop, ProjectSnapshot, ReleaseItem } from '../src/shared/types'

const now = Date.UTC(2026, 11, 28, 9)
const daysAgo = (n: number) => now - n * 86_400_000
const project = (over: Partial<ProjectSnapshot>): ProjectSnapshot => ({
  id: '/p', name: 'app', folder: '/', group: '', git: true, error: null, branch: 'main', webUrl: null, hasRemote: true,
  lastFetch: null, lastActivity: daysAgo(1), files: [], fileCount: 0, filesChangedAt: null, otherWorktrees: [], stashes: 0,
  branches: [], notPushed: 0, oldestNotPushed: null, recent: [], activity: { mine: [], others: [] }, commits: 1, firstCommit: null, suggested: null, scannedAt: now, ...over
})
const kinds = (p: Partial<ProjectSnapshot>, settings = DEFAULTS, summary?: Parameters<typeof whatNeedsYou>[1]) =>
  whatNeedsYou([project(p)], summary ?? {}, settings, now).map((a) => a.kind)

describe('what needs you', () => {
  it('stays silent for a healthy project', () => expect(kinds({})).toEqual([]))
  it('leaves fresh work alone', () =>
    expect(kinds({ notPushed: 2, oldestNotPushed: now - 3_600_000, fileCount: 4, filesChangedAt: now })).toEqual([]))
  it('reports old unpushed and uncommitted work', () =>
    expect(kinds({ notPushed: 2, oldestNotPushed: daysAgo(3), fileCount: 4, filesChangedAt: daysAgo(3) })).toEqual(['not-pushed', 'not-committed']))
  it('reports a quiet month, then treats three quiet months as paused', () => {
    expect(kinds({ lastActivity: daysAgo(29) })).toEqual([])
    expect(kinds({ lastActivity: daysAgo(31) })).toEqual(['quiet'])
    expect(kinds({ lastActivity: daysAgo(120) })).toEqual([])
    expect(kinds({ lastActivity: daysAgo(120) }, readSettings({ projects: { '/p': { status: 'active' } } }))).toEqual(['quiet'])
  })
  it('puts missing online copies first', () => {
    const list = whatNeedsYou([
      project({ id: '/a', name: 'a', notPushed: 1, oldestNotPushed: daysAgo(5) }), project({ id: '/b', name: 'b', hasRemote: false })
    ], {}, DEFAULTS, now)
    expect(list.map((a) => [a.project, a.serious])).toEqual([['b', true], ['a', false]])
  })
  it('respects snooze, hiding and finished projects', () => {
    for (const choice of [{ snoozedUntil: now + 1000 }, { hidden: true }, { status: 'finished' }])
      expect(kinds({ hasRemote: false }, readSettings({ projects: { '/p': choice } }))).toEqual([])
  })
  it('reports work waiting too long for production', () => {
    const waiting = (oldest: number) => ({ '/p': { waiting: 5, maybeLive: 0, oldest, migrations: 1 } })
    expect(kinds({}, DEFAULTS, waiting(daysAgo(3)))).toEqual([])
    expect(kinds({}, DEFAULTS, waiting(daysAgo(20)))).toEqual(['waiting'])
  })
})

describe('reminder times', () => {
  const at = (h: number, m = 0) => new Date(2026, 11, 28, h, m)
  const times = ['10:00', '17:00']
  it('shows each time once', () => {
    expect(dueReminder(at(9, 59), times, null)).toBeNull()
    expect(dueReminder(at(10), times, null)).toBe('2026-12-28 10:00')
    expect(dueReminder(at(10, 5), times, '2026-12-28 10:00')).toBeNull()
    expect(dueReminder(at(17, 1), times, '2026-12-28 10:00')).toBe('2026-12-28 17:00')
    expect(dueReminder(at(10), times, '2026-12-27 17:00')).toBe('2026-12-28 10:00')
  })
  it('catches up after sleep, but not half a day later', () => {
    expect(dueReminder(at(12, 30), times, null)).toBe('2026-12-28 10:00')
    expect(dueReminder(at(14), times, null)).toBeNull()
  })
  it('names at most three projects', () => {
    const items = whatNeedsYou(['a', 'b', 'c', 'd'].map((n) => project({ id: n, name: n, hasRemote: false })), {}, DEFAULTS, now)
    const text = reminderText(items)!
    expect(text.title).toBe('4 projects need you')
    expect(text.body.split('\n')).toHaveLength(4)
    expect(text.body).toContain('and 1 more')
    expect(reminderText([])).toBeNull()
  })
})

describe('settings', () => {
  it('survives a damaged file', () => {
    expect(readSettings('nonsense')).toEqual(DEFAULTS)
    expect(readSettings({ look: 'pink' }).look).toBe('light')
    expect(readSettings({ look: 'dark' }).look).toBe('dark')
    expect(readSettings({ folders: [1, '/a', '/a'], quietDays: -5, reminderTimes: ['99:00'], projects: { '/p': 4 } }))
      .toMatchObject({ folders: ['/a'], quietDays: 1, reminderTimes: DEFAULTS.reminderTimes, projects: { '/p': {} } })
  })
  it('refuses branch names that could be read as commands', () => {
    const stages = (dev: string) => readSettings({ projects: { p: { stages: { dev, production: 'refs/heads/main' } } } }).projects.p.stages
    expect(stages('refs/remotes/origin/dev')).toEqual({ dev: 'refs/remotes/origin/dev', staging: null, production: 'refs/heads/main' })
    for (const bad of ['--output=/x', 'dev', 'refs/heads/a..b', 'refs/heads/a b']) expect(stages(bad)).toBeUndefined()
  })
})

describe('release notes', () => {
  const item = (over: Partial<ReleaseItem>): ReleaseItem => ({
    sha: '1', date: now, author: 'A', mine: true, title: 'Dark mode', kind: 'new', area: null, pr: '4', tickets: ['AB-1'], maybeLive: false, ...over
  })
  const hop: Hop = {
    from: 'a', to: 'b', commits: 3, maybeLive: 1, oldest: now, migrations: ['m.sql'], envFiles: [], dependencyFiles: [], missing: [], sameContent: false,
    items: [item({}), item({ title: 'Total', kind: 'fixed', mine: false, pr: null, tickets: [] }), item({ title: 'Old', maybeLive: true })]
  }
  it('groups changes and lists checks', () => {
    expect(toMarkdown('Shop', hop, { onlyMine: false, withMaybeLive: false })).toBe(
      '## Shop: going to production\n\n### New\n\n- Dark mode (#4, AB-1)\n\n### Fixed\n\n- Total\n\n### Check before release\n\n- 1 database change will run\n')
  })
  it('can show only my work', () => {
    const text = toMarkdown('Shop', hop, { onlyMine: true, withMaybeLive: true })
    expect(text).toContain('Old')
    expect(text).not.toContain('Total')
  })
})
