import { Button } from '@astryxdesign/core/Button'
import { RefreshCw } from 'lucide-react'
import type { AppState, ProjectSnapshot } from '../../shared/types'
import { Bars } from './Bars'
import { Disk } from './Disk'
import { bytes, lastWeeks } from './overview'
import { ago } from './time'

export function About({ project: p, state }: { project: ProjectSnapshot; state: AppState }) {
  const size = state.sizes[p.id]
  const languages = size?.languages ?? []
  const code = languages.reduce((sum, l) => sum + l.bytes, 0)
  return (
    <>
      {p.git && (
        <section className="block">
          <h2>Commits in the last 26 weeks</h2>
          <Bars weeks={lastWeeks(p, 26)} label="Commits on all branches, week by week" shared />
        </section>
      )}
      <div className="halves">
        <section className="block">
          <h2>On this disk {size && <span className="h-count">{bytes(size.total)}</span>}</h2>
          {size ? (
            <>
              <Disk size={size} />
              <p className="quiet measured">Measured {ago(size.at)}. <Button label="Measure all again" size="sm" variant="ghost" icon={<RefreshCw size={14} />} isLoading={state.measuring !== null} onClick={() => void window.gitTrack.measure()} /></p>
            </>
          ) : <p className="lead">{state.measuring ? 'Still being measured.' : 'Not measured yet.'}</p>}
        </section>
        {code > 0 && (
          <section className="block">
            <h2>Languages</h2>
            <ul className="shares">
              {languages.slice(0, 5).map((l) => (
                <li key={l.name}>
                  <span>{l.name}</span><span>{share(l.bytes / code)}</span>
                  <span className="share"><span style={{ width: `${(l.bytes / code) * 100}%` }} /></span>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </>
  )
}

const share = (part: number) => (part < 0.01 ? 'under 1%' : `${Math.round(part * 100)}%`)
