import type { ProjectSnapshot, ReleaseSummary } from '../../shared/types'

const DAY = 86_400_000

export function ago(time: number | null): string {
  if (!time) return 'never'
  const minutes = Math.floor((Date.now() - time) / 60_000)
  if (minutes < 1) return 'just now'
  if (minutes < 60) return `${minutes} min ago`
  if (minutes < 60 * 24) return `${Math.floor(minutes / 60)} h ago`
  const days = Math.floor((Date.now() - time) / DAY)
  if (days < 60) return days === 1 ? 'yesterday' : `${days} days ago`
  return days < 365 ? `${Math.round(days / 30)} months ago` : date(time)
}

export function date(time: number): string {
  const year = new Date(time).getFullYear() === new Date().getFullYear() ? undefined : 'numeric'
  return new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year }).format(time)
}

/** The one short line shown beside a project in the list. */
export function shortState(p: ProjectSnapshot, release?: ReleaseSummary): string {
  if (!p.git) return 'Not in Git'
  if (p.error) return 'Cannot be read'
  if (!p.hasRemote) return 'Only here'
  if (p.notPushed) return `${p.notPushed} not pushed`
  if (p.fileCount) return `${p.fileCount} changed`
  if (release?.waiting) return `${release.waiting} waiting`
  return ago(p.lastActivity)
}
