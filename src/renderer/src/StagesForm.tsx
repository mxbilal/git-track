import { Button } from '@astryxdesign/core/Button'
import { Selector } from '@astryxdesign/core/Selector'
import { useState } from 'react'
import type { ProjectSnapshot, Stages } from '../../shared/types'
import { stageName } from './stage'
import { ago } from './time'

const KNOWN = ['develop', 'dev', 'development', 'staging', 'stage', 'uat', 'main', 'master', 'production', 'prod']

const DAY = 86_400_000

/** Work moves, but the branch called production does not: it is probably not the real one. */
function staleProduction(production: number | undefined, others: (number | undefined)[]): boolean {
  if (!production) return false
  const newest = Math.max(...others.map((d) => d ?? 0))
  return newest - production > 45 * DAY
}

export function StagesForm({ project, current, onSave, onCancel }: {
  project: ProjectSnapshot
  current: Stages | null | undefined
  onSave: (stages: Stages | null) => void
  onCancel?: () => void
}) {
  const start = current ?? project.suggested
  const [dev, setDev] = useState<string | undefined>(start?.dev)
  const [staging, setStaging] = useState<string | null>(start?.staging ?? null)
  const [production, setProduction] = useState<string | undefined>(start?.production)
  const [error, setError] = useState<string | null>(null)

  const online = project.branches.filter((b) => b.remote)
  const rank = (name: string) => (KNOWN.includes(name) ? KNOWN.indexOf(name) : KNOWN.length)
  const severalRemotes = new Set(online.map((b) => b.remote)).size > 1
  // The date matters most here: a branch called "main" that has not moved for months is not production.
  const options = [...online]
    .sort((a, b) => rank(a.name) - rank(b.name) || b.date - a.date)
    .map((b) => ({ value: b.ref, label: severalRemotes ? `${b.remote}/${b.name}` : b.name, description: `Last changed ${ago(b.date)}` }))

  const changed = (ref: string | null | undefined) => online.find((b) => b.ref === ref)?.date
  const hint = (ref: string | null | undefined) => (changed(ref) ? `Last changed ${ago(changed(ref)!)}` : undefined)
  const stale = staleProduction(changed(production), [dev, staging].map(changed))

  const save = () => {
    if (!dev || !production) return setError('Choose a dev branch and a production branch.')
    if (new Set([dev, production, staging].filter(Boolean)).size < (staging ? 3 : 2)) return setError('Each stop needs a different branch.')
    onSave({ dev, staging, production })
  }
  const clear = <T,>(set: (v: T) => void) => (v: T) => {
    setError(null)
    set(v)
  }
  return (
    <section className="stages">
      <h2>{current ? 'Change the branches' : 'Which branches does this project use?'}</h2>
      <p>{current ? 'Pick the branch your users really get.' : 'Names can mislead, so check the dates. Production is the branch your users really get.'}</p>
      <div className="stages-fields">
        <Selector label="Dev" description={hint(dev)} options={options} value={dev} onChange={clear(setDev)} placeholder="Choose" hasSearch={options.length > 8} />
        <Selector label="Staging" description={hint(staging)} isOptional hasClear options={options} value={staging} onChange={clear(setStaging)} placeholder="None" hasSearch={options.length > 8} />
        <Selector label="Production" description={hint(production)} options={options} value={production} onChange={clear(setProduction)} placeholder="Choose" hasSearch={options.length > 8} />
      </div>
      {stale && production && (
        <p className="warn">
          {stageName(production)} has not changed for a long time, although the other branches have. {staging ? `Does ${stageName(staging)} go to your users instead? If so, choose it as production and clear staging.` : 'Check that it is really what your users get.'}
        </p>
      )}
      {!stale && project.suggested && !current && <p className="quiet">Filled in from the names {stageName(project.suggested.dev)} and {stageName(project.suggested.production)}. Correct them if they are wrong.</p>}
      <p className="form-error" aria-live="polite">{error}</p>
      <div className="actions">
        <Button label="Save branches" variant="primary" onClick={save} />
        <Button label="It has only one branch" variant="ghost" onClick={() => onSave(null)} />
        {onCancel && <Button label="Cancel" variant="ghost" onClick={onCancel} />}
      </div>
    </section>
  )
}
