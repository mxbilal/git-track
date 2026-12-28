import { Button } from '@astryxdesign/core/Button'
import { BLOCKED } from './SettingsDialog'
import type { AppState, Attention, AttentionKind } from '../../shared/types'

const DAY = 86_400_000

/** Most important first. A project appears once, under its most important reason. */
const GROUPS: { title: string; kinds: AttentionKind[] }[] = [
  { title: 'Only on this computer', kinds: ['no-online-copy'] },
  { title: 'Not saved online yet', kinds: ['not-pushed', 'not-committed'] },
  { title: 'Waiting for production', kinds: ['waiting'] },
  { title: 'Cannot be read', kinds: ['error'] },
  { title: 'Quiet lately', kinds: ['quiet'] },
  { title: 'Folders without Git', kinds: ['no-git'] }
]

export function NeedsYou({ state, failures, onOpen }: { state: AppState; failures: Record<string, string>; onOpen: (id: string) => void }) {
  const byProject = new Map<string, Attention[]>()
  for (const a of state.attention) byProject.set(a.projectId, [...(byProject.get(a.projectId) ?? []), a])
  const projects = [...byProject.values()]
  const failed = state.projects.filter((p) => failures[p.id])
  return (
    <div className="content">
      <header className="page-head">
        <h1>{projects.length === 0 ? 'Nothing needs you' : projects.length === 1 ? '1 project needs you' : `${projects.length} projects need you`}</h1>
      </header>
      {state.settings.reminders && state.reminderShown === false && <p className="warn">{BLOCKED}</p>}
      {projects.length === 0 && (
        <p className="lead">{state.scanning ? 'Still looking through your projects…' : 'Everything is saved online and nothing has been waiting too long.'}</p>
      )}
      {GROUPS.map(({ title, kinds }) => {
        const items = projects.filter(([first]) => kinds.includes(first.kind))
        if (items.length === 0) return null
        return (
          <section className="block" key={title}>
            <h2>{title} <span className="h-count">{items.length}</span></h2>
            <ul className="needs">
              {items.map((list) => <Item key={list[0].projectId} items={list} state={state} onOpen={onOpen} plain={kinds[0] === 'no-git'} />)}
            </ul>
          </section>
        )
      })}
      {failed.length > 0 && (
        <section className="block">
          <h2>Could not check online</h2>
          <ul className="plain">
            {failed.map((p) => <li key={p.id}><button type="button" className="link" onClick={() => onOpen(p.id)}>{p.name}</button> {failures[p.id]}</li>)}
          </ul>
        </section>
      )}
    </div>
  )
}

function Item({ items, state, onOpen, plain }: { items: Attention[]; state: AppState; onOpen: (id: string) => void; plain: boolean }) {
  const [{ projectId, project }] = items
  const choice = state.settings.projects[projectId] ?? {}
  const group = state.projects.find((p) => p.id === projectId)?.group.trim()
  const change = (next: typeof choice) => void window.gitTrack.setChoice(projectId, { ...choice, ...next })
  return (
    <li>
      <button type="button" className="needs-main" onClick={() => onOpen(projectId)}>
        <span><strong data-name={projectId}>{project}</strong>{group && <span className="needs-where">{group}</span>}</span>
        {!plain && items.map((a) => <span key={a.id}>{a.kind === 'no-online-copy' ? a.text.replace(/^Only on this computer\. /, '') : a.text}</span>)}
      </button>
      {plain && <Button label="Hide" size="sm" variant="ghost" aria-label={`Hide ${project}`} onClick={() => change({ hidden: true })} />}
      <Button label="Remind me in a week" size="sm" variant="ghost" aria-label={`Remind me about ${project} in a week`} onClick={() => change({ snoozedUntil: Date.now() + 7 * DAY })} />
    </li>
  )
}
