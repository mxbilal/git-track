import { useState } from 'react'
import { plural } from '../../shared/notes'
import type { Week } from './overview'

const WEEK = 7 * 86_400_000
const day = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short' })
const month = new Intl.DateTimeFormat('en-GB', { month: 'short' })

/** Commits for each week. Hover, or focus and use the arrow keys, to read one week. */
export function Bars({ weeks, label, shared }: { weeks: Week[]; label: string; shared?: boolean }) {
  const [at, setAt] = useState<number | null>(null)
  const top = Math.max(1, ...weeks.map((w) => w.mine + w.others))
  const now = Date.now()
  const start = (i: number) => now - (weeks.length - i) * WEEK
  const span = (i: number) => `${day.format(start(i) + 86_400_000)} to ${day.format(start(i) + WEEK)}`
  const words = (w: Week) => (shared ? `${w.mine} by you, ${w.others} by others` : plural(w.mine, 'commit'))
  const move = (step: number) => setAt((i) => Math.min(weeks.length - 1, Math.max(0, (i ?? weeks.length) + step)))
  return (
    <figure className="bars-figure">
      <div
        className="bars" role="img" aria-label={`${label}. ${at === null ? 'Use the arrow keys to read each week.' : `${span(at)}: ${words(weeks[at])}`}`} tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === 'ArrowLeft') move(-1)
          else if (e.key === 'ArrowRight') move(1)
          else return
          e.preventDefault()
        }}
        onBlur={() => setAt(null)} onPointerLeave={() => setAt(null)}
      >
        <span className="bars-top">{top}</span>
        {weeks.map((w, i) => (
          <span key={i} className="bar" data-on={at === i || undefined} style={{ '--i': i } as React.CSSProperties} onPointerEnter={() => setAt(i)}>
            {w.others > 0 && <span className="bar-others" style={{ height: `${(w.others / top) * 100}%` }} />}
            {w.mine > 0 && <span className="bar-mine" style={{ height: `${(w.mine / top) * 100}%` }} />}
          </span>
        ))}
        {at !== null && (
          <span className="bars-tip" style={{ left: `${Math.min(86, Math.max(14, ((at + 0.5) / weeks.length) * 100))}%` }}>
            <strong>{words(weeks[at])}</strong>
            {span(at)}
          </span>
        )}
      </div>
      <figcaption className="bars-months" aria-hidden="true">
        {weeks.map((_, i) => {
          const name = month.format(start(i) + WEEK)
          const first = i > 0 && month.format(start(i - 1) + WEEK) !== name
          return first && i < weeks.length - 1 ? <span key={i} style={{ left: `${(i / weeks.length) * 100}%` }}>{name}</span> : null
        })}
      </figcaption>
      {shared && (
        <p className="legend"><span className="key key-files" /> You <span className="key key-made" /> Others</p>
      )}
    </figure>
  )
}

/** The same weeks, small enough for a list row. */
export function Spark({ weeks }: { weeks: Week[] }) {
  const top = Math.max(4, ...weeks.map((w) => w.mine + w.others))
  const mine = weeks.reduce((s, w) => s + w.mine, 0)
  const others = weeks.reduce((s, w) => s + w.others, 0)
  const words = mine + others === 0 ? `No commits in ${weeks.length} weeks` : `${plural(mine + others, 'commit')} in ${weeks.length} weeks, ${mine} by you`
  return (
    <span className="spark" role="img" aria-label={words} title={words}>
      {weeks.map((w, i) => (
        <span key={i} className="bar">
          {w.others > 0 && <span className="bar-others" style={{ height: `${(w.others / top) * 100}%` }} />}
          {w.mine > 0 && <span className="bar-mine" style={{ height: `${(w.mine / top) * 100}%` }} />}
        </span>
      ))}
    </span>
  )
}
