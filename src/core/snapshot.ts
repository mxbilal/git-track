import { stat } from 'node:fs/promises'
import { join, isAbsolute } from 'node:path'
import type { BranchInfo, ChangedFile, CommitInfo, ProjectSnapshot, Stages } from '../shared/types'
import type { Found } from './discover'
import { git, tryGit, webAddress } from './git'
import { isMe, whoAmI, type Me } from './me'

const MAX_FILES = 200

export async function takeSnapshot(found: Found, chosen?: Stages | null): Promise<ProjectSnapshot> {
  const base: ProjectSnapshot = {
    id: found.path, name: found.name, folder: found.folder, group: found.group, git: found.git, error: null,
    branch: null, webUrl: null, hasRemote: false, lastFetch: null, lastActivity: null, files: [], fileCount: 0,
    filesChangedAt: null, otherWorktrees: [], stashes: 0, branches: [], notPushed: 0, oldestNotPushed: null,
    recent: [], activity: noActivity(), commits: null, firstCommit: null, suggested: null, scannedAt: Date.now()
  }
  if (!found.git) return base
  try {
    return await read(base, chosen)
  } catch (e) {
    return { ...base, error: explain(e instanceof Error ? e.message : String(e)) }
  }
}

function explain(message: string): string {
  if (/dubious ownership/i.test(message)) return 'Git does not trust this folder because another user owns it.'
  if (/took too long/i.test(message)) return 'Git took too long to answer for this project.'
  return message.split('\n')[0].slice(0, 200)
}

async function read(base: ProjectSnapshot, chosen?: Stages | null): Promise<ProjectSnapshot> {
  const cwd = base.id
  const [statusText, refs, remotes, worktrees, stashes, places, recent, weeks, me] = await Promise.all([
    git(cwd, ['status', '--porcelain=v2', '--branch', '-z', '--untracked-files=normal']),
    readBranches(cwd),
    tryGit(cwd, ['remote']),
    tryGit(cwd, ['worktree', 'list', '--porcelain', '-z']),
    tryGit(cwd, ['stash', 'list', '--format=%H']),
    tryGit(cwd, ['rev-parse', '--git-common-dir', '--is-shallow-repository']),
    tryGit(cwd, ['log', '-15', '--no-show-signature', `--format=${COMMIT_FORMAT}`]),
    tryGit(cwd, ['log', '--branches', '--remotes', `--since=${WEEKS * 7}.days`, '--no-show-signature', '--format=%ct%x1f%an%x1f%ae']),
    whoAmI(cwd)
  ])
  const status = parseStatus(statusText)
  const [commonDir, shallow] = lines(places)
  const history = parseCommits(recent ?? '')
  const names = lines(remotes)
  const main = names.includes('origin') ? 'origin' : names[0]
  const address = main ? await tryGit(cwd, ['remote', 'get-url', main]) : null
  const local = refs.filter((b) => !b.remote)
  const online = refs.filter((b) => b.remote)
  const suggested = suggestStages(refs, main ?? null)

  if (names.length > 0) await markUnpushed(cwd, local, online, chosen?.dev ?? suggested?.dev ?? null, main)
  const waiting = local.filter((b) => b.onlyHere > 0 && !b.merged)
  const notPushed = waiting.length ? await countOnlyHere(cwd, waiting) : { count: 0, oldest: null }

  const filesChangedAt = await newestEdit(cwd, status.files)
  const others = await readWorktrees(cwd, worktrees ?? '')
  const commitDates = local.map((b) => b.date)
  return {
    ...base,
    branch: status.branch,
    webUrl: address ? webAddress(address) : null,
    hasRemote: names.length > 0,
    lastFetch: commonDir ? await modified(join(absolute(cwd, commonDir), 'FETCH_HEAD')) : null,
    lastActivity: Math.max(0, filesChangedAt ?? 0, ...commitDates) || null,
    files: status.files.slice(0, MAX_FILES),
    fileCount: status.files.length,
    filesChangedAt,
    otherWorktrees: others,
    stashes: lines(stashes).length,
    branches: refs,
    notPushed: notPushed.count,
    oldestNotPushed: notPushed.oldest,
    recent: history,
    activity: countWeeks(weeks ?? '', me, Date.now()),
    ...(await readAge(cwd, shallow === 'true' ? undefined : history[0]?.sha)),
    suggested,
    scannedAt: Date.now()
  }
}

export const WEEKS = 26
const WEEK = 7 * 86_400_000

const noActivity = () => ({ mine: Array<number>(WEEKS).fill(0), others: Array<number>(WEEKS).fill(0) })

export function countWeeks(text: string, me: Me, now: number): ProjectSnapshot['activity'] {
  const activity = noActivity()
  for (const line of lines(text)) {
    const [date, author, email] = line.split('\x1f')
    // A clock that was set wrong can put a commit in the future; it counts as this week.
    const back = Math.max(0, Math.floor((now - Number(date) * 1000) / WEEK))
    if (back < WEEKS) activity[isMe({ author, email }, me) ? 'mine' : 'others'][WEEKS - 1 - back]++
  }
  return activity
}

const ages = new Map<string, Pick<ProjectSnapshot, 'commits' | 'firstCommit'>>()

/** Walks the whole history, so the answer is kept until there is a new commit. */
async function readAge(cwd: string, head: string | undefined): Promise<Pick<ProjectSnapshot, 'commits' | 'firstCommit'>> {
  if (!head) return { commits: null, firstCommit: null }
  const known = ages.get(head)
  if (known) return known
  const [count, roots] = await Promise.all([
    tryGit(cwd, ['rev-list', '--count', head]),
    tryGit(cwd, ['log', '--max-parents=0', '--no-show-signature', '--format=%ct', head])
  ])
  const starts = lines(roots).map(Number)
  const age = { commits: count === null ? null : Number(count), firstCommit: starts.length ? Math.min(...starts) * 1000 : null }
  ages.set(head, age)
  return age
}

export const COMMIT_FORMAT = '%H%x1f%ct%x1f%an%x1f%s'

export function parseCommits(text: string): CommitInfo[] {
  return lines(text).map((line) => {
    const [sha, date, author, ...subject] = line.split('\x1f')
    return { sha, date: Number(date) * 1000, author, subject: subject.join('\x1f') }
  })
}

export function lines(text: string | null): string[] {
  return (text ?? '').split(/\r?\n/).filter(Boolean)
}

function absolute(cwd: string, path: string): string {
  return isAbsolute(path) ? path : join(cwd, path)
}

async function modified(path: string): Promise<number | null> {
  try {
    return (await stat(path)).mtimeMs
  } catch {
    return null
  }
}

export function parseStatus(text: string): { branch: string | null; files: ChangedFile[] } {
  const parts = text.split('\0')
  const files: ChangedFile[] = []
  let branch: string | null = null
  for (let i = 0; i < parts.length; i++) {
    const part = parts[i]
    if (part.startsWith('# branch.head ')) {
      const name = part.slice(14)
      branch = name === '(detached)' ? null : name
    } else if (part.startsWith('? ')) {
      files.push({ path: part.slice(2), kind: 'new' })
    } else if (part.startsWith('1 ')) {
      const code = part.slice(2, 4)
      files.push({ path: after(part, 8), kind: code.includes('D') ? 'deleted' : code.includes('A') ? 'new' : 'changed' })
    } else if (part.startsWith('2 ')) {
      files.push({ path: after(part, 9), kind: 'renamed' })
      i++ // the old name follows as its own part
    } else if (part.startsWith('u ')) {
      files.push({ path: after(part, 10), kind: 'conflict' })
    }
  }
  return { branch, files }
}

/** The text after a number of spaces, so file names may hold spaces themselves. */
function after(text: string, spaces: number): string {
  let at = -1
  for (let n = 0; n < spaces; n++) at = text.indexOf(' ', at + 1)
  return text.slice(at + 1)
}

async function readBranches(cwd: string): Promise<BranchInfo[]> {
  const fields = [
    '%(refname)', '%(symref)', '%(objectname)', '%(committerdate:unix)', '%(upstream)', '%(upstream:track,nobracket)',
    '%(authorname)', '%(subject)'
  ]
  const text = await git(cwd, ['for-each-ref', `--format=${fields.join('%1f')}`, 'refs/heads', 'refs/remotes'])
  return lines(text).flatMap((line) => {
    const [ref, symref, sha, date, upstream, track, author, ...subject] = line.split('\x1f')
    if (symref) return []
    const remote = ref.startsWith('refs/remotes/') ? ref.split('/')[2] : null
    return [{
      ref,
      name: ref.split('/').slice(remote ? 3 : 2).join('/'),
      remote,
      sha,
      date: Number(date) * 1000,
      author,
      subject: subject.join('\x1f'),
      upstream: upstream || null,
      ahead: Number(/ahead (\d+)/.exec(track)?.[1] ?? 0),
      behind: Number(/behind (\d+)/.exec(track)?.[1] ?? 0),
      onlyHere: 0,
      merged: false
    }]
  })
}

const DEV = ['develop', 'dev', 'development']
const STAGING = ['staging', 'stage', 'stg', 'uat', 'preprod']
const PRODUCTION = ['production', 'prod', 'main', 'master', 'live']

/** Only a starting point for the person to correct: branch names often mislead. */
export function suggestStages(branches: BranchInfo[], remote: string | null): Stages | null {
  const pool = branches.filter((b) => b.remote === remote)
  const pick = (names: string[]) => names.map((n) => pool.find((b) => b.name === n)).find(Boolean)?.ref ?? null
  const dev = pick(DEV)
  const staging = pick(STAGING)
  const production = pick(PRODUCTION)
  if (dev && production) return { dev, staging, production }
  if (dev && staging) return { dev, staging: null, production: staging }
  if (staging && production) return { dev: staging, staging: null, production }
  return null
}

async function markUnpushed(
  cwd: string, local: BranchInfo[], online: BranchInfo[], devRef: string | null, remote: string
): Promise<void> {
  const onlineShas = new Set(online.map((b) => b.sha))
  const candidates = local.filter((b) => !onlineShas.has(b.sha) && (!b.upstream || b.ahead > 0))
  if (candidates.length === 0) return
  const base =
    online.find((b) => b.ref === devRef) ??
    ['develop', 'dev', 'main', 'master'].map((n) => online.find((b) => b.remote === remote && b.name === n)).find(Boolean)
  await Promise.all(
    candidates.map(async (branch) => {
      branch.onlyHere = Number((await tryGit(cwd, ['rev-list', '--count', branch.ref, '--not', '--remotes'])) ?? 0)
      if (branch.onlyHere > 0 && base) branch.merged = await isMergedByAnotherName(cwd, branch, base)
    })
  )
}

const mergedCache = new Map<string, boolean>()

/** Squash merges give the same work new commit ids, so the work itself is compared. */
async function isMergedByAnotherName(cwd: string, branch: BranchInfo, base: BranchInfo): Promise<boolean> {
  const key = `${branch.sha}:${base.sha}`
  const known = mergedCache.get(key)
  if (known !== undefined) return known
  const answer = await compareWork(cwd, branch.sha, base.sha)
  mergedCache.set(key, answer)
  return answer
}

async function compareWork(cwd: string, branch: string, base: string): Promise<boolean> {
  const left = await tryGit(cwd, ['rev-list', '--count', '--no-merges', '--cherry-pick', '--right-only', `${base}...${branch}`])
  if (left !== null && Number(left) === 0) return true
  const start = (await tryGit(cwd, ['merge-base', base, branch]))?.trim()
  if (!start) return false
  const changed = (await tryGit(cwd, ['diff', '--name-only', '-z', start, branch]))?.split('\0').filter(Boolean) ?? []
  if (changed.length === 0) return true
  if (changed.length > 150) return false
  const paths = ['--', ...changed.map((p) => `:(literal,top)${p}`)]
  const same = await tryGit(cwd, ['diff', '--quiet', branch, base, ...paths])
  if (same !== null) return true
  const patch = ['--no-ext-diff', '--no-textconv', '--no-color']
  const mine = await tryGit(cwd, ['diff', ...patch, start, branch])
  if (!mine) return false
  const mineId = (await tryGit(cwd, ['patch-id', '--stable'], { input: mine }))?.split(' ')[0]
  if (!mineId) return false
  const theirs = await tryGit(cwd, ['log', '-p', '--no-merges', '-n', '300', ...patch, `${start}..${base}`, ...paths], { timeout: 20_000 })
  if (!theirs) return false
  const ids = await tryGit(cwd, ['patch-id', '--stable'], { input: theirs })
  return lines(ids).some((line) => line.startsWith(mineId))
}

async function countOnlyHere(cwd: string, branches: BranchInfo[]): Promise<{ count: number; oldest: number | null }> {
  const text = await tryGit(cwd, ['log', '--no-show-signature', '--format=%ct', ...branches.map((b) => b.ref), '--not', '--remotes'])
  const dates = lines(text).map(Number)
  return { count: dates.length, oldest: dates.length ? Math.min(...dates) * 1000 : null }
}

async function newestEdit(cwd: string, files: ChangedFile[]): Promise<number | null> {
  const times = await Promise.all(files.slice(0, MAX_FILES).map((f) => modified(join(cwd, f.path))))
  return Math.max(0, ...times.map((t) => t ?? 0)) || null
}

async function readWorktrees(cwd: string, text: string): Promise<ProjectSnapshot['otherWorktrees']> {
  const blocks = text.split('\0\0').map((b) => b.split('\0')).filter((b) => b[0]?.startsWith('worktree '))
  const others = blocks.slice(1).filter((b) => !b.some((l) => l.startsWith('prunable') || l === 'bare')).slice(0, 30)
  return Promise.all(
    others.map(async (block) => {
      const path = block[0].slice(9)
      const status = await tryGit(path, ['status', '--porcelain=v2', '-z', '--untracked-files=normal'])
      const branch = block.find((l) => l.startsWith('branch '))?.slice(7).replace('refs/heads/', '') ?? null
      return { path, branch, files: status ? parseStatus(status).files.length : 0 }
    })
  ).then((list) => list.filter((w) => w.path !== cwd))
}
