import { execFileSync } from 'node:child_process'
import { mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { findProjects } from '../src/core/discover'
import { git, webAddress } from '../src/core/git'
import { takeSnapshot } from '../src/core/snapshot'
import { Repo, tempFolder } from './repo'

const trash: string[] = []
function folder(): string {
  const path = tempFolder()
  trash.push(path)
  return path
}
function online(repo: Repo): string {
  const bare = folder()
  execFileSync('git', ['init', '-q', '--bare', '-b', 'main', bare])
  repo.git('remote', 'add', 'origin', bare)
  repo.git('push', '-q', '-u', 'origin', 'main')
  return bare
}
const snap = (path: string) => takeSnapshot({ path, name: 'x', folder: path, group: '', git: true })
afterEach(() => trash.splice(0).forEach((p) => rmSync(p, { recursive: true, force: true })))

describe('finding projects', () => {
  it('finds every project inside a folder, however it is grouped', async () => {
    const root = folder()
    new Repo(join(root, 'one'))
    // Windows cannot make a folder whose name ends in a space.
    const client = process.platform === 'win32' ? 'client a' : 'client a '
    new Repo(join(root, client, 'two'))
    new Repo(join(root, 'one', 'inner'))
    new Repo(join(root, 'node_modules', 'lib'))
    mkdirSync(join(root, 'loose', 'src'), { recursive: true })
    writeFileSync(join(root, 'loose', 'package.json'), '{}')
    mkdirSync(join(root, 'photos'))
    const found = await findProjects(root)
    expect(found.map((f) => [f.name, f.group, f.git]).sort()).toEqual([
      ['loose', '', false], ['one', '', true], ['two', client, true]
    ])
  })

  it('does not list a second worktree as a project', async () => {
    const root = folder()
    const repo = new Repo(join(root, 'app'))
    repo.commit('first')
    repo.git('worktree', 'add', '-q', join(root, 'app-side'))
    writeFileSync(join(root, 'app-side', 'draft.txt'), 'x')
    expect((await findProjects(root)).map((f) => f.name)).toEqual(['app'])
    expect((await snap(repo.path)).otherWorktrees).toMatchObject([{ branch: 'app-side', files: 1 }])
  })

  it('accepts a project chosen directly', async () => {
    const repo = new Repo(folder())
    expect(await findProjects(repo.path)).toMatchObject([{ path: repo.path, git: true }])
  })
})

describe('reading a project', () => {
  it('reads an empty project without failing', async () => {
    expect(await snap(new Repo(folder()).path)).toMatchObject({ error: null, branch: 'main', branches: [], hasRemote: false })
  })

  it('reads changed files, including names with spaces and Urdu', async () => {
    const repo = new Repo(folder())
    repo.commit('first', 'a b.txt')
    repo.commit('second', 'old.txt', 'long enough text to be seen as a rename')
    repo.git('mv', 'old.txt', 'new name.txt')
    repo.write('a b.txt', 'changed')
    repo.write('پٹری.txt', 'x')
    const s = await snap(repo.path)
    expect(s.files.map((f) => [f.path, f.kind]).sort()).toEqual([
      ['a b.txt', 'changed'], ['new name.txt', 'renamed'], ['پٹری.txt', 'new']
    ])
    expect(s.filesChangedAt).toBeGreaterThan(Date.now() - 60_000)
  })

  it('counts commits that were never pushed', async () => {
    const repo = new Repo(folder())
    repo.commit('first')
    online(repo)
    expect((await snap(repo.path)).notPushed).toBe(0)
    repo.commit('second')
    repo.git('switch', '-q', '-c', 'idea')
    repo.commit('third')
    const s = await snap(repo.path)
    expect(s.notPushed).toBe(2)
    expect(s.branches.find((b) => b.name === 'idea' && !b.remote)).toMatchObject({ onlyHere: 2, upstream: null })
  })

  it('does not call squash-merged work unpushed', async () => {
    const repo = new Repo(folder())
    repo.commit('first')
    online(repo)
    repo.git('switch', '-q', '-c', 'feature')
    repo.commit('part one', 'f.txt', 'one\n')
    repo.commit('part two', 'f.txt', 'one\ntwo\n')
    repo.git('switch', '-q', 'main')
    repo.git('merge', '-q', '--squash', 'feature')
    repo.git('commit', '-q', '-m', 'Feature (#3)')
    repo.commit('later edit', 'f.txt', 'one\ntwo\nthree\n')
    repo.git('push', '-q')
    const s = await snap(repo.path)
    expect(s.branches.find((b) => b.name === 'feature')).toMatchObject({ onlyHere: 2, merged: true })
    expect(s.notPushed).toBe(0)
  })

  it('leaves the project exactly as it was', async () => {
    const repo = new Repo(folder())
    repo.commit('first')
    online(repo)
    repo.write('draft.txt', 'x')
    const look = () => [repo.git('status', '--porcelain'), repo.git('for-each-ref'), repo.git('count-objects', '-v')]
    const before = look()
    await snap(repo.path)
    expect(look()).toEqual(before)
  })
})

describe('safety', () => {
  it.each([['push'], ['commit', '-m', 'x'], ['merge', 'x'], ['worktree', 'remove', 'x'], ['stash', 'drop'], ['config', 'user.name', 'x'], ['remote', 'add', 'x', 'y']])(
    'refuses git %s %s', async (...args) => { await expect(git('.', args)).rejects.toThrow('does not run') }
  )

  it('never shows a token stored in a remote address', () => {
    expect(webAddress('https://user:ghp_secret@github.com/a/b.git')).toBe('https://github.com/a/b')
    expect(webAddress('git@github.com:a/b.git')).toBe('https://github.com/a/b')
    expect(webAddress('git@github.com-work:a/b.git')).toBe('https://github.com/a/b')
    expect(webAddress('ssh://git@gitlab.com:22/a/b.git')).toBe('https://gitlab.com/a/b')
    expect(webAddress('/Users/me/repo.git')).toBeNull()
    expect(webAddress('file:///x')).toBeNull()
  })
})
