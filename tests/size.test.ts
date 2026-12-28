import { linkSync, symlinkSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { countWeeks, takeSnapshot, WEEKS } from '../src/core/snapshot'
import { measure } from '../src/core/size'
import { Repo } from './repo'

const repos: Repo[] = []
const repo = () => {
  const r = new Repo()
  repos.push(r)
  return r
}
afterEach(() => repos.splice(0).forEach((r) => r.remove()))

describe('size', () => {
  it('keeps own files, history and downloaded packages apart', () => {
    const r = repo()
    r.commit('code', 'src/app.ts', 'a'.repeat(9000))
    r.write('node_modules/x/index.js', 'b'.repeat(200_000))
    r.write('node_modules/x/.git/big', 'c'.repeat(50_000))
    const size = measure(r.path)
    expect(size.total).toBe(size.files + size.git + size.made)
    expect(size.files).toBeGreaterThanOrEqual(9000)
    expect(size.files).toBeLessThan(50_000)
    expect(size.made).toBeGreaterThanOrEqual(250_000)
    expect(size.git).toBeGreaterThan(0)
    expect(size.fileCount).toBe(1)
    expect(size.languages).toEqual([{ name: 'TypeScript', bytes: 9000 }])
  })
  it('counts linked files once and does not follow shortcuts', () => {
    const r = repo()
    r.write('data.bin', 'x'.repeat(100_000))
    const before = measure(r.path).files
    linkSync(join(r.path, 'data.bin'), join(r.path, 'same.bin'))
    symlinkSync(r.path, join(r.path, 'loop'))
    expect(measure(r.path).files).toBe(before)
  })
  it('leaves bundled code out of the languages and survives a missing folder', () => {
    const r = repo()
    r.write('lib.min.js', 'x'.repeat(5000))
    r.write('huge.js', 'x'.repeat(600_000))
    r.write('main.py', 'x')
    expect(measure(r.path).languages.map((l) => l.name)).toEqual(['Python'])
    expect(measure(join(r.path, 'nothing')).total).toBe(0)
  })
})

describe('activity', () => {
  const now = Date.UTC(2026, 11, 28)
  const line = (daysAgo: number, author: string, email: string) => [now / 1000 - daysAgo * 86_400, author, email].join('\x1f')
  it('sorts commits into weeks, mine apart from others', () => {
    const { mine, others } = countWeeks(
      [line(0, 'Me', 'ME@x.com'), line(6, 'me', 'old@x.com'), line(8, 'Sara', 's@x.com'), line(400, 'Me', 'me@x.com'), line(-3, 'Me', 'me@x.com')].join('\n'),
      { name: 'Me', email: 'me@x.com' }, now
    )
    expect(mine).toHaveLength(WEEKS)
    expect(mine.at(-1)).toBe(3)
    expect(others.at(-2)).toBe(1)
    expect([...mine, ...others].reduce((a, b) => a + b)).toBe(4)
  })
  it('knows how many commits there are and when the project began', async () => {
    const r = repo()
    r.commit('one')
    r.commit('two')
    const found = { path: r.path, name: 'x', folder: r.path, group: '', git: true }
    const s = await takeSnapshot(found)
    expect(s.commits).toBe(2)
    expect(s.firstCommit).toBeLessThan(s.recent[0].date)
  })
})
