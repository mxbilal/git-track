import { plural } from '../shared/notes'
import type { Attention, AttentionKind, ProjectSnapshot, ProjectStatus, ReleaseSummary, Settings } from '../shared/types'

const DAY = 86_400_000
const LONG_QUIET = 90

/** A project nobody touched for three months is taken as paused until the person says otherwise. */
export function statusOf(project: ProjectSnapshot, settings: Settings, now = Date.now()): ProjectStatus {
  const chosen = settings.projects[project.id]?.status
  if (chosen) return chosen
  return project.lastActivity && now - project.lastActivity > LONG_QUIET * DAY ? 'paused' : 'active'
}

const ORDER: AttentionKind[] = ['no-online-copy', 'not-pushed', 'not-committed', 'waiting', 'error', 'quiet', 'no-git']

export function whatNeedsYou(
  projects: ProjectSnapshot[], summaries: Record<string, ReleaseSummary>, settings: Settings, now = Date.now()
): Attention[] {
  const list = projects.flatMap((p) => {
    const choice = settings.projects[p.id]
    const status = statusOf(p, settings, now)
    if (choice?.hidden || status === 'finished' || (choice?.snoozedUntil ?? 0) > now) return []
    return check(p, summaries[p.id], settings, status === 'active', now)
  })
  return list.sort((a, b) => ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind) || a.project.localeCompare(b.project))
}

function check(p: ProjectSnapshot, release: ReleaseSummary | undefined, settings: Settings, active: boolean, now: number): Attention[] {
  const found: Attention[] = []
  const add = (kind: AttentionKind, text: string, serious = false) =>
    found.push({ id: `${p.id}:${kind}`, projectId: p.id, project: p.name, kind, serious, text })
  const age = (time: number | null) => (time ? Math.floor((now - time) / DAY) : 0)

  if (!p.git) {
    add('no-git', 'Not in Git. There is no history and no online copy.', true)
    return found
  }
  if (p.error) {
    add('error', p.error)
    return found
  }
  if (!p.hasRemote) {
    const extra = p.fileCount ? ` ${plural(p.fileCount, 'file is', 'files are')} also not committed.` : ''
    add('no-online-copy', `Only on this computer. No online copy is set up.${extra}`, true)
  } else {
    if (p.notPushed && age(p.oldestNotPushed) >= 1) {
      add('not-pushed', `${plural(p.notPushed, 'commit')} not pushed, the oldest from ${ago(p.oldestNotPushed!, now)}.`)
    }
    if (active && p.fileCount && age(p.filesChangedAt) >= 2) {
      add('not-committed', `${plural(p.fileCount, 'changed file')} not committed, last edited ${ago(p.filesChangedAt!, now)}.`)
    }
  }
  if (active && release && release.waiting > 0 && age(release.oldest) >= settings.waitingDays) {
    const database = release.migrations ? `, with ${plural(release.migrations, 'database change')}` : ''
    add('waiting', `${plural(release.waiting, 'change')} waiting for production${database}. The oldest is from ${ago(release.oldest!, now)}.`)
  }
  if (active && p.lastActivity && age(p.lastActivity) >= settings.quietDays) {
    add('quiet', `Quiet for ${plural(age(p.lastActivity), 'day')}.`)
  }
  return found
}

export function ago(time: number, now = Date.now()): string {
  const days = Math.floor((now - time) / DAY)
  if (days < 1) return 'today'
  if (days === 1) return 'yesterday'
  if (days < 60) return `${days} days ago`
  if (days < 365) return `${Math.round(days / 30)} months ago`
  return days < 730 ? 'over a year ago' : `${Math.floor(days / 365)} years ago`
}

/**
 * The reminder that should be shown now, if any. A time missed while the computer slept still counts
 * for three hours, and only the latest one is shown.
 */
export function dueReminder(now: Date, times: string[], lastShown: string | null): string | null {
  const day = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
  const minutes = now.getHours() * 60 + now.getMinutes()
  const passed = times.filter((t) => {
    const [h, m] = t.split(':').map(Number)
    const late = minutes - (h * 60 + m)
    return late >= 0 && late < 180
  })
  const latest = passed.sort().at(-1)
  if (!latest) return null
  const key = `${day} ${latest}`
  return lastShown && lastShown >= key ? null : key
}

export function reminderText(items: Attention[]): { title: string; body: string } | null {
  if (items.length === 0) return null
  // One line for each project, so one messy project does not fill the whole reminder.
  const perProject = items.filter((a, i) => items.findIndex((b) => b.projectId === a.projectId) === i)
  const shown = perProject.slice(0, 3)
  const rest = perProject.length - shown.length
  return {
    title: perProject.length === 1 ? '1 project needs you' : `${perProject.length} projects need you`,
    body: shown.map((a) => `${a.project}: ${a.text}`).join('\n') + (rest > 0 ? `\nand ${rest} more` : '')
  }
}
