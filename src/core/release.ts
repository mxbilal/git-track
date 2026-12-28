import type { ChangeKind, Hop, ReleaseItem, ReleaseReport, Stages } from '../shared/types'
import { git, tryGit } from './git'
import { isMe, whoAmI, type Me } from './me'
import { COMMIT_FORMAT, lines, parseCommits } from './snapshot'

interface Commit {
  sha: string
  parents: string[]
  tree: string
  date: number
  author: string
  email: string
  subject: string
  body: string
}

const FORMAT = '%H%x1f%P%x1f%T%x1f%ct%x1f%an%x1f%ae%x1f%s%x1f%b%x1e'

async function readCommits(cwd: string, args: string[]): Promise<Commit[]> {
  const text = await git(cwd, ['log', '--no-show-signature', `--format=${FORMAT}`, ...args])
  return text.split('\x1e').flatMap((raw) => {
    const [sha, parents, tree, date, author, email, subject, body] = raw.replace(/^\s+/, '').split('\x1f')
    if (!sha) return []
    return [{
      sha, parents: parents.split(' ').filter(Boolean), tree, date: Number(date) * 1000, author, email,
      subject: subject ?? '', body: (body ?? '').trim()
    }]
  })
}

export async function releaseReport(cwd: string, stages: Stages): Promise<ReleaseReport> {
  const me = await whoAmI(cwd)
  const skip = [stages.dev, stages.staging, stages.production].filter((s): s is string => !!s).map(shortName)
  const hop = (from: string, to: string) => compare(cwd, from, to, me, skip)
  const [toProduction, toStaging, stagingToProduction, lastRelease] = await Promise.all([
    hop(stages.dev, stages.production),
    stages.staging ? hop(stages.dev, stages.staging) : null,
    stages.staging ? hop(stages.staging, stages.production) : null,
    readLastRelease(cwd, stages.production)
  ])
  return { toProduction, toStaging, stagingToProduction, lastRelease }
}

async function readLastRelease(cwd: string, ref: string): Promise<ReleaseReport['lastRelease']> {
  const [tip, tag] = await Promise.all([
    git(cwd, ['log', '-1', '--format=%ct', ref]),
    tryGit(cwd, ['for-each-ref', '--merged', ref, '--sort=-creatordate', '--count=1', '--format=%(refname:short)%1f%(creatordate:unix)', 'refs/tags'])
  ])
  const [name, date] = (tag ?? '').trim().split('\x1f')
  const moved = Number(tip.trim()) * 1000
  return { date: Math.max(moved, date ? Number(date) * 1000 : 0), tag: name || null }
}

export function shortName(ref: string): string {
  return ref.startsWith('refs/remotes/') ? ref.split('/').slice(3).join('/') : ref.replace('refs/heads/', '')
}

export async function compare(cwd: string, from: string, to: string, me: Me, stageNames: string[]): Promise<Hop> {
  const [ahead, behind, sameContent] = await Promise.all([
    readCommits(cwd, [`${to}..${from}`]),
    readCommits(cwd, [`${from}..${to}`]),
    tryGit(cwd, ['diff', '--quiet', from, to]).then((r) => r !== null)
  ])
  const empty: Hop = {
    from, to, items: [], commits: 0, maybeLive: 0, oldest: null, migrations: [], envFiles: [],
    dependencyFiles: [], missing: [], sameContent
  }
  if (ahead.length === 0 && behind.length === 0) return empty

  const tip = (await git(cwd, ['rev-parse', from])).trim()
  const waiting = sameContent ? [] : afterSquashedRelease(ahead, behind, tip)
  const oldest = waiting.length ? Math.min(...waiting.map((c) => c.date)) : Date.now()
  // Selective releases and hotfixes copy work to production under new ids. Only recent text is searched,
  // so an old mention of the same number does not count.
  const recentText = waiting.length
    ? await readCommits(cwd, ['--since', new Date(oldest).toISOString(), to])
    : []
  const items = markLive(collectItems(waiting, tip, me, stageNames), recentText)
  const files = waiting.length ? await changedFiles(cwd, from, to) : []
  const added = new Set(files.filter((f) => f.status === 'A').map((f) => f.path))
  return {
    ...empty,
    items,
    commits: waiting.filter((c) => c.parents.length < 2).length,
    maybeLive: items.filter((i) => i.maybeLive).length,
    oldest: items.length ? Math.min(...items.map((i) => i.date)) : null,
    migrations: [...added].filter((p) => MIGRATION.test(p)),
    envFiles: files.map((f) => f.path).filter((p) => ENV_FILE.test(p)),
    dependencyFiles: files.map((f) => f.path).filter((p) => DEPENDENCIES.test(p)),
    missing: await missingWork(cwd, from, to, ahead)
  }
}

const MIGRATION = /(^|\/)(migrations?|alembic\/versions)\/(?!.*(readme|__init__|meta\/|\.md$|snapshot))[^/]+(\/[^/]+)?$/i
const ENV_FILE = /(^|\/)\.?env[^/]*\.(example|sample|template|dist)$|(^|\/)(example|sample)\.env$/i
const DEPENDENCIES = /(^|\/)(package\.json|pyproject\.toml|requirements[^/]*\.txt|Cargo\.toml|go\.mod|pubspec\.yaml|composer\.json|Gemfile|build\.gradle(\.kts)?)$/

/**
 * When a whole branch was released as one squashed commit, the files on both sides were identical at that
 * moment. Everything up to that commit is already released, although Git still lists it.
 */
export function afterSquashedRelease(ahead: Commit[], behind: Commit[], tip: string): Commit[] {
  const releasedTrees = new Set(behind.map((c) => c.tree))
  if (releasedTrees.size === 0) return ahead
  const byId = new Map(ahead.map((c) => [c.sha, c]))
  let at: string | undefined = tip
  while (at && byId.has(at)) {
    const commit: Commit = byId.get(at)!
    if (releasedTrees.has(commit.tree)) {
      const released = new Set<string>()
      const stack = [commit.sha]
      while (stack.length) {
        const sha = stack.pop()!
        if (released.has(sha) || !byId.has(sha)) continue
        released.add(sha)
        stack.push(...byId.get(sha)!.parents)
      }
      return ahead.filter((c) => !released.has(c.sha))
    }
    at = commit.parents[0]
  }
  return ahead
}

/** One entry for each merged pull request or direct commit, the way a person would list them. */
export function collectItems(commits: Commit[], tip: string, me: Me, stageNames: string[]): ReleaseItem[] {
  const byId = new Map(commits.map((c) => [c.sha, c]))
  const items: ReleaseItem[] = []
  const seen = new Set<string>()
  const starts = [tip]
  while (starts.length) {
    let at: string | undefined = starts.pop()
    while (at && byId.has(at) && !seen.has(at)) {
      seen.add(at)
      const commit: Commit = byId.get(at)!
      const described = describe(commit, stageNames)
      // A plain "git pull" puts other people's work on the second line of history, so that line is read too.
      if (described === 'follow') starts.push(...commit.parents.slice(1))
      else if (described) {
        const writer = (commit.parents[1] && byId.get(commit.parents[1])) || commit
        items.push({
          sha: commit.sha,
          date: commit.date,
          author: writer.author,
          mine: isMe(writer, me),
          ...described,
          maybeLive: false
        })
      }
      at = commit.parents[0]
    }
  }
  return removeUndone(items).sort((a, b) => b.date - a.date)
}

type Described = Pick<ReleaseItem, 'title' | 'kind' | 'area' | 'pr' | 'tickets'>

function describe(commit: Commit, stageNames: string[]): Described | 'follow' | null {
  const { subject, body } = commit
  let title = subject
  let pr: string | null = null
  if (commit.parents.length > 1) {
    const github = /^Merge pull request #(\d+) from [^/\s]+\/(\S+)/.exec(subject)
    const branch = /^Merge (?:remote-tracking )?branch '([^']+)'(?: of (\S+))?(?: into '?([^'\s]+)'?)?/.exec(subject)
    const firstLine = body.split('\n')[0]?.trim()
    if (github) {
      pr = github[1]
      const source = github[2]
      title = firstLine || words(source)
      if (stageNames.includes(source)) return 'follow'
    } else if (branch) {
      const source = branch[1].replace(/^origin\//, '')
      if (branch[2] || stageNames.includes(source)) return 'follow'
      pr = /See merge request \S*!(\d+)/.exec(body)?.[1] ?? null
      title = pr && firstLine ? firstLine : words(source)
    }
  } else {
    const squash = /\s\(#(\d+)\)\s*$/.exec(subject)
    if (squash) {
      pr = squash[1]
      title = subject.slice(0, squash.index)
    }
  }
  if (/\bback-?(merge|sync)\b/i.test(title)) return null
  const tickets = [...new Set(`${title}\n${body}`.match(/\b[A-Z][A-Z0-9]{1,9}-\d+\b/g) ?? [])].filter((t) => !NOT_TICKETS.test(t))
  return { ...readTitle(title), pr, tickets }
}

const NOT_TICKETS = /^(UTF|ISO|SHA|RFC|CVE|PYSEC|GHSA|ES|HTTP|WCAG|H|MD|AES|RSA)-/

function words(branch: string): string {
  return branch.replace(/^[^/]+\//, '').replace(/[-_]+/g, ' ')
}

/** Reads titles such as "feat(journal): live day notes (TRA-12)". */
export function readTitle(raw: string): Pick<ReleaseItem, 'title' | 'kind' | 'area'> {
  const match = /^(\w+)(?:\(([^)]*)\))?!?:\s*(.+)$/s.exec(raw.trim())
  const type = match?.[1].toLowerCase()
  const kind: ChangeKind =
    type === 'feat' || type === 'feature' ? 'new'
    : type === 'fix' || type === 'hotfix' || type === 'bugfix' || type === 'perf' ? 'fixed'
    : !type && /^(add|new|introduce)\b/i.test(raw) ? 'new'
    : !type && /^(fix|repair|correct)\b/i.test(raw) ? 'fixed'
    : 'other'
  let text = (match ? match[3] : raw).trim()
  text = text.replace(/\s*\((?:refs?\s+)?[A-Z][A-Z0-9]{1,9}-\d+(?:,\s*[A-Z][A-Z0-9]{1,9}-\d+)*\)\s*$/i, '')
  return { title: text.charAt(0).toUpperCase() + text.slice(1), kind, area: match?.[2]?.trim() || null }
}

/** Drops work that was reverted before it was released, unless it came back later. */
function removeUndone(items: ReleaseItem[]): ReleaseItem[] {
  const undone = new Set<ReleaseItem>()
  const newestFirst = [...items].sort((a, b) => b.date - a.date)
  for (const item of newestFirst) {
    const target = /^Revert "(.+)"$/.exec(item.title)?.[1]
    if (!target || undone.has(item) || /^(Revert|Reapply) "/.test(target)) continue
    const plain = readTitle(target.replace(/\s\(#\d+\)$/, '')).title
    if (items.some((i) => i.title === `Reapply "${target}"`)) continue
    const original = newestFirst.find((i) => i.title === plain && i.date <= item.date && !undone.has(i))
    if (original) {
      undone.add(item)
      undone.add(original)
    }
  }
  return items.filter((i) => !undone.has(i))
}

export function markLive(items: ReleaseItem[], released: Pick<Commit, 'subject' | 'body'>[]): ReleaseItem[] {
  const text = released.map((c) => `${c.subject}\n${c.body}`).join('\n')
  const prs = new Set([...text.matchAll(/[#!](\d+)\b/g)].map((m) => m[1]))
  const tickets = new Set(text.match(/\b[A-Z][A-Z0-9]{1,9}-\d+\b/g) ?? [])
  const titles = new Set(released.map((c) => readTitle(c.subject.replace(/\s\(#\d+\)\s*$/, '')).title))
  return items.map((item) => ({
    ...item,
    maybeLive:
      (!!item.pr && prs.has(item.pr)) ||
      titles.has(item.title) ||
      (item.tickets.length > 0 && item.tickets.every((t) => tickets.has(t)))
  }))
}

async function changedFiles(cwd: string, from: string, to: string): Promise<{ status: string; path: string }[]> {
  const text = await tryGit(cwd, ['diff', '--name-status', '--no-renames', '-z', to, from])
  const parts = (text ?? '').split('\0')
  const files = []
  for (let i = 0; i + 1 < parts.length; i += 2) files.push({ status: parts[i], path: parts[i + 1] })
  return files
}

/** Hotfixes made straight on the later branch, which the next release could undo. */
async function missingWork(cwd: string, from: string, to: string, ahead: Commit[]): Promise<Hop['missing']> {
  const text = await tryGit(cwd, [
    'log', '--no-show-signature', '--no-merges', '--cherry-pick', '--right-only', '-n', '200', `--format=${COMMIT_FORMAT}%x1f`, `${from}...${to}`
  ])
  const commits = parseCommits(lines(text).map((l) => l.replace(/\x1f$/, '')).join('\n'))
  if (commits.length === 0) return []
  const known = await readKnownText(cwd, from, ahead)
  return commits.filter((c) => {
    if (/^(release|prod release|version)\b|^v?\d+\.\d+/i.test(c.subject)) return false
    const title = readTitle(c.subject.replace(/\s\(#\d+\)\s*$/, '')).title
    const tickets = c.subject.match(/\b[A-Z][A-Z0-9]{1,9}-\d+\b/g) ?? []
    return !known.titles.has(title) && !(tickets.length > 0 && tickets.every((t) => known.tickets.has(t)))
  })
}

async function readKnownText(cwd: string, from: string, ahead: Commit[]): Promise<{ titles: Set<string>; tickets: Set<string> }> {
  const titles = new Set<string>()
  const tickets = new Set<string>()
  const older = lines(await tryGit(cwd, ['log', '-n', '3000', '--format=%s', from]))
  for (const subject of [...ahead.map((c) => `${c.subject}`), ...ahead.map((c) => c.body.split('\n')[0]), ...older]) {
    titles.add(readTitle(subject.replace(/\s\(#\d+\)\s*$/, '')).title)
    for (const t of subject.match(/\b[A-Z][A-Z0-9]{1,9}-\d+\b/g) ?? []) tickets.add(t)
  }
  return { titles, tickets }
}
