import type { ChangeKind, Hop, ReleaseItem } from './types'

export interface NoteOptions {
  onlyMine: boolean
  withMaybeLive: boolean
}

export const KIND_TITLES: Record<ChangeKind, string> = { new: 'New', fixed: 'Fixed', other: 'Other changes' }
export const KIND_ORDER: ChangeKind[] = ['new', 'fixed', 'other']

export function chooseItems(hop: Hop, options: NoteOptions): ReleaseItem[] {
  return hop.items.filter((i) => (!options.onlyMine || i.mine) && (options.withMaybeLive || !i.maybeLive))
}

export function plural(count: number, one: string, many = `${one}s`): string {
  return `${count.toLocaleString('en')} ${count === 1 ? one : many}`
}

/** Things worth a look before a release, in plain words. */
export function releaseChecks(hop: Hop): string[] {
  const checks = []
  if (hop.migrations.length) checks.push(`${plural(hop.migrations.length, 'database change')} will run`)
  if (hop.envFiles.length) checks.push(`The list of environment settings changed (${hop.envFiles.join(', ')})`)
  if (hop.dependencyFiles.length) checks.push(`Packages changed (${hop.dependencyFiles.slice(0, 3).join(', ')}${hop.dependencyFiles.length > 3 ? ' and more' : ''})`)
  if (hop.missing.length) checks.push(`${plural(hop.missing.length, 'change')} on production may be missing from dev, so this release could undo ${hop.missing.length === 1 ? 'it' : 'them'}`)
  return checks
}

export function toMarkdown(project: string, hop: Hop, options: NoteOptions): string {
  const items = chooseItems(hop, options)
  const parts = [`## ${project}: going to production`]
  for (const kind of KIND_ORDER) {
    const group = items.filter((i) => i.kind === kind)
    if (group.length === 0) continue
    parts.push(`### ${KIND_TITLES[kind]}\n\n${group.map(line).join('\n')}`)
  }
  if (items.length === 0) parts.push('Nothing is waiting.')
  const checks = releaseChecks(hop)
  if (checks.length && items.length) parts.push(`### Check before release\n\n${checks.map((c) => `- ${c}`).join('\n')}`)
  return `${parts.join('\n\n')}\n`
}

function line(item: ReleaseItem): string {
  const refs = [...(item.pr ? [`#${item.pr}`] : []), ...item.tickets.slice(0, 3)]
  return `- ${item.title}${refs.length ? ` (${refs.join(', ')})` : ''}`
}
