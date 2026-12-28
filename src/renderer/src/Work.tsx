import { plural } from '../../shared/notes'
import type { ProjectSnapshot } from '../../shared/types'
import { ago } from './time'

const KINDS = { new: 'New', changed: 'Changed', deleted: 'Deleted', renamed: 'Renamed', conflict: 'Conflict' }

export function Work({ project: p }: { project: ProjectSnapshot }) {
  const waiting = p.branches.filter((b) => !b.remote && b.onlyHere > 0 && !b.merged).sort((a, b) => b.date - a.date)
  const merged = p.branches.filter((b) => !b.remote && b.onlyHere > 0 && b.merged)
  const desks = p.otherWorktrees.filter((w) => w.files > 0)
  const clean = !p.fileCount && !waiting.length && !desks.length && !p.stashes
  return (
    <>
      {clean && <p className="lead">{p.hasRemote ? 'Everything here is committed and pushed.' : 'Everything is committed, but only on this computer.'}</p>}
      {waiting.length > 0 && (
        <section className="block">
          <h2>Not pushed <span className="h-count">{plural(waiting.length, 'branch', 'branches')}</span></h2>
          <ul className="lines">
            {waiting.map((b) => (
              <li key={b.ref}>
                <span className="line-main"><strong>{b.name}</strong> {b.subject}</span>
                <span className="line-side">{plural(b.onlyHere, 'commit')}</span>
                <span className="line-side line-date">{ago(b.date)}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
      {p.fileCount > 0 && (
        <section className="block">
          <h2>Not committed <span className="h-count">{plural(p.fileCount, 'file')}{p.branch ? ` on ${p.branch}` : ''}</span></h2>
          <ul className="lines">
            {p.files.slice(0, 60).map((f) => (
              <li key={f.path}><span className="line-main path">{f.path}</span><span className="line-side">{KINDS[f.kind]}</span></li>
            ))}
          </ul>
          {p.fileCount > 60 && <p className="quiet">and {p.fileCount - 60} more</p>}
        </section>
      )}
      {desks.length > 0 && (
        <section className="block">
          <h2>Not committed in other worktrees</h2>
          <ul className="lines">
            {desks.map((w) => (
              <li key={w.path}><span className="line-main"><strong>{w.branch ?? 'No branch'}</strong> <span className="path quiet">{w.path}</span></span><span className="line-side">{plural(w.files, 'file')}</span></li>
            ))}
          </ul>
        </section>
      )}
      {(p.stashes > 0 || merged.length > 0) && (
        <p className="quiet block">
          {p.stashes > 0 && `${plural(p.stashes, 'stash', 'stashes')} saved for later. `}
          {merged.length > 0 && `${plural(merged.length, 'old branch looks', 'old branches look')} already merged, so ${merged.length === 1 ? 'it is' : 'they are'} not counted as unpushed.`}
        </p>
      )}
    </>
  )
}
