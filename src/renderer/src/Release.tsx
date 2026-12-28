import { Button } from '@astryxdesign/core/Button'
import { CheckboxInput } from '@astryxdesign/core/CheckboxInput'
import { SegmentedControl, SegmentedControlItem } from '@astryxdesign/core/SegmentedControl'
import { Check, Copy } from 'lucide-react'
import { useState } from 'react'
import { chooseItems, KIND_ORDER, KIND_TITLES, plural, releaseChecks, toMarkdown } from '../../shared/notes'
import type { ProjectSnapshot, ReleaseItem, ReleaseReport } from '../../shared/types'
import { ago, date } from './time'
import type { HopName } from './Track'

const FIRST = 15

export function Release({ project, report, hop, onHop, hasStaging }: {
  project: ProjectSnapshot
  report: ReleaseReport | null
  hop: HopName
  onHop: (hop: HopName) => void
  hasStaging: boolean
}) {
  const [onlyMine, setOnlyMine] = useState(false)
  const [withMaybeLive, setWithMaybeLive] = useState(false)
  const [copied, setCopied] = useState(false)
  if (!report) return <p className="lead">Comparing the branches…</p>
  const current = report[hop] ?? report.toProduction
  const options = { onlyMine, withMaybeLive }
  const items = chooseItems(current, options)
  const checks = releaseChecks(current)

  const copy = async () => {
    await window.gitTrack.copy(toMarkdown(project.name, current, options))
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }
  return (
    <div className="release">
      <div className="toolbar">
        {hasStaging && (
          <SegmentedControl label="Part of the line" size="sm" value={hop} onChange={(v) => onHop(v as HopName)}>
            <SegmentedControlItem value="toStaging" label="Dev to staging" />
            <SegmentedControlItem value="stagingToProduction" label="Staging to production" />
            <SegmentedControlItem value="toProduction" label="Dev to production" />
          </SegmentedControl>
        )}
        <CheckboxInput label="Only my work" size="sm" value={onlyMine} onChange={setOnlyMine} />
        {current.maybeLive > 0 && <CheckboxInput label={`Include ${current.maybeLive} that may already be live`} size="sm" value={withMaybeLive} onChange={setWithMaybeLive} />}
        <span className="grow" />
        <Button label={copied ? 'Copied' : 'Copy release notes'} size="sm" variant="primary" icon={copied ? <Check size={15} /> : <Copy size={15} />} onClick={() => void copy()} />
      </div>
      {items.length === 0 && (
        <p className="lead">{current.items.length === 0 ? 'Nothing is waiting. Both branches carry the same work.' : 'Nothing matches these choices.'}</p>
      )}
      {items.length > 0 && checks.length > 0 && (
        <section className="checks">
          <h2>Check before release</h2>
          <ul>{checks.map((c) => <li key={c}>{c}</li>)}</ul>
          {current.missing.length > 0 && (
            <details>
              <summary>Show what may be missing from dev</summary>
              <ul className="plain">{current.missing.slice(0, 20).map((c) => <li key={c.sha}>{c.subject} <span className="quiet">{date(c.date)}</span></li>)}</ul>
            </details>
          )}
        </section>
      )}
      {KIND_ORDER.map((kind) => <Group key={kind} title={KIND_TITLES[kind]} items={items.filter((i) => i.kind === kind)} project={project} />)}
    </div>
  )
}

function Group({ title, items, project }: { title: string; items: ReleaseItem[]; project: ProjectSnapshot }) {
  const [all, setAll] = useState(false)
  if (items.length === 0) return null
  return (
    <section className="block">
      <h2>{title} <span className="h-count">{items.length}</span></h2>
      <ul className="lines">
        {(all ? items : items.slice(0, FIRST)).map((i) => (
          <li key={i.sha}>
            <span className="line-main">
              {i.title}
              {i.maybeLive && <span className="tag">Maybe live</span>}
            </span>
            {i.pr && project.webUrl ? (
              <button type="button" className="link line-side" onClick={() => void window.gitTrack.openWeb(project.id, { pr: i.pr! })}>#{i.pr}</button>
            ) : (
              <span className="line-side">{i.pr ? `#${i.pr}` : ''}</span>
            )}
            <span className="line-side">{i.author}</span>
            <span className="line-side line-date">{ago(i.date)}</span>
          </li>
        ))}
      </ul>
      {items.length > FIRST && <Button label={all ? 'Show fewer' : `Show ${plural(items.length - FIRST, 'more', 'more')}`} size="sm" variant="ghost" onClick={() => setAll(!all)} />}
    </section>
  )
}
