import { Button } from '@astryxdesign/core/Button'
import { useState } from 'react'
import type { BranchInfo, ProjectSnapshot } from '../../shared/types'
import { ago } from './time'

const FIRST = 25

export function Branches({ project }: { project: ProjectSnapshot }) {
  const [all, setAll] = useState(false)
  const branches = merge(project.branches)
  if (branches.length === 0) return <p className="lead">No branches yet.</p>
  return (
    <>
      <ul className="lines">
        {(all ? branches : branches.slice(0, FIRST)).map(({ key, name, info, where }) => (
          <li key={key}>
            <span className="line-main"><strong>{name}</strong> {info.subject}</span>
            <span className="line-side">{where}</span>
            <span className="line-side line-date">{ago(info.date)}</span>
          </li>
        ))}
      </ul>
      {branches.length > FIRST && <Button label={all ? 'Show fewer' : `Show ${branches.length - FIRST} more`} size="sm" variant="ghost" onClick={() => setAll(!all)} />}
    </>
  )
}

/** A branch that is both here and online is one line, not two. */
function merge(all: BranchInfo[]) {
  const local = all.filter((b) => !b.remote)
  const tracked = new Set(local.map((b) => b.upstream))
  return [
    ...local.map((b) => ({ key: b.ref, name: b.name, info: b, where: describe(b) })),
    ...all.filter((b) => b.remote && !tracked.has(b.ref)).map((b) => ({ key: b.ref, name: b.name, info: b, where: 'Online only' }))
  ].sort((a, b) => b.info.date - a.info.date)
}

function describe(b: BranchInfo): string {
  if (b.merged && b.onlyHere) return 'Looks merged'
  if (!b.upstream) return b.onlyHere ? 'Never pushed' : 'Only here, nothing new'
  const parts = [b.ahead ? `${b.ahead} to push` : '', b.behind ? `${b.behind} to pull` : ''].filter(Boolean)
  return parts.join(', ') || 'Up to date'
}
