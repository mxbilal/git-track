import { whatNeedsYou } from '../core/attention'
import { findProjects, type Found } from '../core/discover'
import { findGit, forgetGit, git, GitError } from '../core/git'
import { releaseReport } from '../core/release'
import { takeSnapshot } from '../core/snapshot'
import type { AppState, FetchResult, ProjectSnapshot, ReleaseReport, ReleaseSummary, Stages } from '../shared/types'
import type { Sizes } from './sizes'
import type { Store } from './store'

/** Knows every project and keeps the picture fresh. It reads; the only thing it updates is "git fetch". */
export class Engine {
  private projects = new Map<string, ProjectSnapshot>()
  private reports = new Map<string, { key: string; report: ReleaseReport }>()
  private checking = new Set<string>()
  private scan: Promise<void> | null = null
  private again = false
  lastScan = 0

  constructor(
    private readonly store: Store,
    private readonly sizes: Sizes,
    private readonly info: { version: string; platform: string },
    private readonly changed: () => void
  ) {}

  state(): AppState {
    const { settings } = this.store
    const projects = [...this.projects.values()]
    const summaries: Record<string, ReleaseSummary> = {}
    for (const p of projects) {
      const cached = this.reports.get(p.id)
      if (cached && cached.key === this.releaseKey(p)) summaries[p.id] = summarise(cached.report)
    }
    return {
      settings, projects, summaries,
      attention: whatNeedsYou(projects, summaries, settings),
      ...this.sizes.state(projects.map((p) => p.id)),
      scanning: this.scan !== null,
      checking: [...this.checking],
      gitMissing: findGit() === null,
      reminderShown: this.store.reminderShown,
      ...this.info
    }
  }

  project(id: string): ProjectSnapshot | undefined {
    return this.projects.get(id)
  }

  /** Asking again while a scan runs starts one more scan afterwards, so new choices are never missed. */
  refresh(): Promise<void> {
    if (this.scan) {
      this.again = true
      return this.scan
    }
    this.scan = this.scanAll().finally(() => {
      this.scan = null
      this.lastScan = Date.now()
      this.changed()
    })
    this.changed()
    return this.scan
  }

  private async scanAll(): Promise<void> {
    do {
      this.again = false
      forgetGit()
      if (findGit() === null) return
      const found = await this.findAll()
      for (const id of this.projects.keys()) if (!found.has(id)) this.projects.delete(id)
      await Promise.all([...found.values()].map((f) => this.read(f)))
    } while (this.again)
    this.measure()
  }

  private async findAll(): Promise<Map<string, Found>> {
    const lists = await Promise.all(this.store.settings.folders.map(findProjects))
    const all = new Map<string, Found>()
    // The same project can sit inside two chosen folders; it is listed once.
    for (const found of lists.flat()) if (!all.has(found.path)) all.set(found.path, found)
    return all
  }

  private async read(found: Found): Promise<void> {
    const snapshot = await takeSnapshot(found, this.stages(found.path))
    this.projects.set(found.path, snapshot)
    await this.release(found.path).catch(() => null)
    this.changed()
  }

  measure(again = false): void {
    const { projects } = this.store.settings
    this.sizes.want([...this.projects.keys()].filter((id) => !projects[id]?.hidden), again)
  }

  async rescan(id: string): Promise<void> {
    const p = this.projects.get(id)
    if (p) await this.read({ path: p.id, name: p.name, folder: p.folder, group: p.group, git: p.git })
  }

  private stages(id: string): Stages | null | undefined {
    return this.store.settings.projects[id]?.stages
  }

  /** Changes when any chosen branch moves, so a comparison is only redone when it has to be. */
  private releaseKey(p: ProjectSnapshot): string | null {
    const stages = this.stages(p.id)
    if (!stages) return null
    const parts = [stages.dev, stages.staging, stages.production].map((ref) =>
      ref ? `${ref}@${p.branches.find((b) => b.ref === ref)?.sha ?? 'gone'}` : '-'
    )
    return parts.some((x) => x.endsWith('@gone')) ? null : parts.join(' ')
  }

  async release(id: string): Promise<ReleaseReport | null> {
    const p = this.projects.get(id)
    const stages = this.stages(id)
    const key = p && this.releaseKey(p)
    if (!p || !stages || !key) return null
    const cached = this.reports.get(id)
    if (cached?.key === key) return cached.report
    const report = await releaseReport(id, stages)
    this.reports.set(id, { key, report })
    return report
  }

  async checkOnline(ids: string[]): Promise<FetchResult[]> {
    const todo = ids.filter((id) => this.projects.get(id)?.hasRemote && !this.checking.has(id))
    todo.forEach((id) => this.checking.add(id))
    this.changed()
    const results: FetchResult[] = []
    const next = async (): Promise<void> => {
      const id = todo.shift()
      if (!id) return
      results.push(await this.fetchOne(id))
      this.checking.delete(id)
      await this.rescan(id)
      return next()
    }
    await Promise.all([next(), next(), next(), next()])
    return results
  }

  private async fetchOne(id: string): Promise<FetchResult> {
    const stages = this.stages(id)
    const remotes = new Set(
      [stages?.dev, stages?.production].flatMap((r) => (r?.startsWith('refs/remotes/') ? [r.split('/')[2]] : []))
    )
    if (remotes.size === 0) {
      const names = [...new Set(this.projects.get(id)?.branches.flatMap((b) => b.remote ?? []))]
      remotes.add(names.includes('origin') || names.length === 0 ? 'origin' : names[0])
    }
    try {
      for (const remote of remotes)
        await git(id, ['fetch', '--quiet', '--no-prune', '--no-recurse-submodules', '--no-auto-maintenance', '--', remote], { timeout: 90_000 })
      return { id, ok: true, message: null }
    } catch (e) {
      return { id, ok: false, message: explainFetch(e) }
    }
  }
}

function summarise(report: ReleaseReport): ReleaseSummary {
  const waiting = report.toProduction.items.filter((i) => !i.maybeLive)
  return {
    waiting: waiting.length,
    maybeLive: report.toProduction.maybeLive,
    oldest: waiting.length ? Math.min(...waiting.map((i) => i.date)) : null,
    migrations: report.toProduction.migrations.length
  }
}

function explainFetch(e: unknown): string {
  const text = e instanceof GitError ? e.message : String(e)
  if (/not found|does not exist|access rights|permission denied|authentication|could not read (username|password)|403|terminal prompts/i.test(text))
    return 'This project could not be opened online. It may have moved, or the Git login on this computer has no access to it.'
  if (/could not resolve host|network|timed? ?out|unable to access|took too long/i.test(text))
    return 'Could not reach the online copy. Check your internet connection.'
  return text.split('\n')[0].slice(0, 160)
}
