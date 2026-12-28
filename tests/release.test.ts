import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { compare, readTitle } from '../src/core/release'
import { Repo } from './repo'

const DEV = 'refs/heads/develop'
const PROD = 'refs/heads/main'
const me = { name: 'Test Person', email: 'test@example.com' }
let repo: Repo
const hop = () => compare(repo.path, DEV, PROD, me, ['develop', 'main'])
const titles = async () => (await hop()).items.map((i) => i.title)

beforeEach(() => {
  repo = new Repo()
  repo.commit('first')
  repo.git('switch', '-q', '-c', 'develop')
})
afterEach(() => repo.remove())

describe('what is waiting for production', () => {
  it('lists merged pull requests and direct commits, newest first', async () => {
    repo.pullRequest(1, 'feat/login', 'feat(auth): sign in with Google', 'develop')
    repo.commit('fix: wrong total')
    const report = await hop()
    expect(report.items.map((i) => [i.title, i.kind, i.area, i.pr])).toEqual([
      ['Wrong total', 'fixed', null, null],
      ['Sign in with Google', 'new', 'auth', '1']
    ])
    expect(report.items.every((i) => i.mine)).toBe(true)
    expect(report.maybeLive).toBe(0)
  })

  it('is empty after a release made with a merge commit', async () => {
    repo.commit('feat: one')
    repo.git('switch', '-q', 'main')
    repo.git('merge', '-q', '--no-ff', '-m', 'release', 'develop')
    expect(await titles()).toEqual([])
  })

  it('leaves out work released as one squashed commit', async () => {
    repo.commit('feat: one')
    repo.commit('feat: two')
    repo.git('switch', '-q', 'main')
    repo.git('merge', '-q', '--squash', 'develop')
    repo.git('commit', '-q', '-m', 'Release 1')
    expect(await titles()).toEqual([])
    repo.git('switch', '-q', 'develop')
    repo.commit('feat: three')
    expect(await titles()).toEqual(['Three'])
  })

  it('marks work from a selective release as maybe live, by pull request number', async () => {
    repo.pullRequest(7, 'feat/a', 'feat: alpha', 'develop')
    repo.pullRequest(8, 'feat/b', 'feat: beta', 'develop')
    repo.git('switch', '-q', 'main')
    repo.commit('Prod release: selective (#7)', 'other.txt')
    const report = await hop()
    expect(report.items.map((i) => [i.title, i.maybeLive])).toEqual([['Beta', false], ['Alpha', true]])
  })

  it('marks work as maybe live by ticket and by title', async () => {
    repo.commit('feat: gamma (ABC-12)')
    repo.commit('fix: delta')
    repo.commit('fix: epsilon (ABC-13)')
    repo.git('switch', '-q', 'main')
    repo.commit('hotfix: something for ABC-12', 'x.txt')
    repo.commit('fix: delta', 'y.txt', 'different')
    const report = await hop()
    expect(report.items.filter((i) => i.maybeLive).map((i) => i.title).sort()).toEqual(['Delta', 'Gamma'])
  })

  it('does not count a number that production mentioned long before the work', async () => {
    repo.git('switch', '-q', 'main')
    repo.commit('chore: note about #9')
    repo.git('switch', '-q', 'develop')
    repo.pullRequest(9, 'feat/n', 'feat: nine', 'develop')
    expect((await hop()).maybeLive).toBe(0)
  })

  it('warns about a hotfix that never came back to dev', async () => {
    repo.commit('feat: one')
    repo.git('switch', '-q', 'main')
    const fix = repo.commit('hotfix: stop the crash')
    repo.commit('hotfix: second')
    repo.git('switch', '-q', 'develop')
    expect((await hop()).missing.map((c) => c.subject)).toEqual(['hotfix: second', 'hotfix: stop the crash'])
    repo.git('cherry-pick', fix)
    expect((await hop()).missing.map((c) => c.subject)).toEqual(['hotfix: second'])
  })

  it('ignores production being merged back into dev', async () => {
    repo.commit('feat: one')
    repo.git('switch', '-q', 'main')
    repo.commit('hotfix: crash')
    repo.git('switch', '-q', 'develop')
    repo.git('merge', '-q', '--no-ff', '-m', "Merge branch 'main' into develop", 'main')
    expect(await titles()).toEqual(['One'])
    expect((await hop()).missing).toEqual([])
  })

  it('still sees work that arrived through a plain git pull', async () => {
    repo.git('switch', '-q', '-c', 'teammate')
    repo.commit('feat: from a teammate')
    repo.git('switch', '-q', 'develop')
    repo.commit('feat: mine')
    repo.git('merge', '-q', '--no-ff', '-m', "Merge branch 'develop' of github.com:team/app into develop", 'teammate')
    expect((await titles()).sort()).toEqual(['From a teammate', 'Mine'])
  })

  it('leaves out work that was reverted before release', async () => {
    repo.commit('feat: good')
    const bad = repo.commit('feat: bad idea')
    repo.git('revert', '--no-edit', bad)
    expect(await titles()).toEqual(['Good'])
  })

  it('finds database changes, environment names and dependencies', async () => {
    repo.commit('feat: table', 'supabase/migrations/002_table.sql')
    repo.commit('chore: env', '.env.example')
    repo.commit('chore: deps', 'package.json', '{}')
    repo.commit('docs: migrations', 'migrations/README.md')
    const report = await hop()
    expect(report.migrations).toEqual(['supabase/migrations/002_table.sql'])
    expect(report.envFiles).toEqual(['.env.example'])
    expect(report.dependencyFiles).toEqual(['package.json'])
  })
})

describe('titles', () => {
  it.each([
    ['feat(journal): live notes (TRA-12)', 'Live notes', 'new', 'journal'],
    ['fix!: total', 'Total', 'fixed', null],
    ['Add dark mode', 'Add dark mode', 'new', null],
    ['Note: this is text', 'This is text', 'other', null],
    ['Update readme', 'Update readme', 'other', null]
  ])('%s', (raw, title, kind, area) => expect(readTitle(raw)).toEqual({ title, kind, area }))
})
