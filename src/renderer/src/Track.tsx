import type { Hop, ProjectSnapshot, ReleaseReport, Stages } from '../../shared/types'
import { stageName } from './stage'

export type HopName = 'toProduction' | 'toStaging' | 'stagingToProduction'

interface Props {
  project: ProjectSnapshot
  stages: Stages | null
  report: ReleaseReport | null
  hop: HopName
  onHop: (hop: HopName) => void
  checking: boolean
}

/** The project as a railway line: work leaves this computer and stops at each branch until production. */
export function Track({ project, stages, report, hop, onHop, checking }: Props) {
  if (!project.hasRemote)
    return (
      <div className="track" data-checking={checking || undefined}>
        <Board name="This computer" here />
        <Rail text="No online copy" level="broken" />
        <Board name="Online" missing />
      </div>
    )
  const pushed = project.notPushed
    ? { text: `${project.notPushed} not pushed`, level: 'waiting' as const }
    : { text: 'All pushed', level: 'clear' as const }
  if (!stages) {
    const online = project.branches.filter((b) => b.remote)
    return (
      <div className="track" data-checking={checking || undefined}>
        <Board name="This computer" here />
        <Rail {...pushed} />
        <Board name={online.length === 1 ? online[0].name : 'Online'} />
      </div>
    )
  }
  return (
    <div className="track" data-checking={checking || undefined}>
      <Board name="This computer" here />
      <Rail {...pushed} />
      <Board name={stageName(stages.dev)} role="Dev" />
      {stages.staging && (
        <>
          <HopRail hop={report?.toStaging} pressed={hop === 'toStaging'} onPress={() => onHop('toStaging')} />
          <Board name={stageName(stages.staging)} role="Staging" />
          <HopRail hop={report?.stagingToProduction} pressed={hop === 'stagingToProduction'} onPress={() => onHop('stagingToProduction')} />
        </>
      )}
      {!stages.staging && <HopRail hop={report?.toProduction} />}
      <Board name={stageName(stages.production)} role="Production" />
    </div>
  )
}

function Board({ name, role, here, missing }: { name: string; role?: string; here?: boolean; missing?: boolean }) {
  return (
    <span className={`board${here ? ' board-here' : ''}${missing ? ' board-missing' : ''}`}>
      <span className="board-name" title={name}>{name}</span>
      {role && <span className="board-role">{role}</span>}
    </span>
  )
}

function HopRail({ hop, pressed, onPress }: { hop: Hop | null | undefined; pressed?: boolean; onPress?: () => void }) {
  if (!hop) return <Rail text="Counting…" level="clear" />
  const waiting = hop.items.length - hop.maybeLive
  return <Rail text={waiting ? `${waiting} waiting` : 'Nothing waiting'} level={waiting ? 'waiting' : 'clear'} pressed={pressed} onPress={onPress} />
}

function Rail({ text, level, pressed, onPress }: { text: string; level: 'waiting' | 'clear' | 'broken'; pressed?: boolean; onPress?: () => void }) {
  return (
    <span className="rail" data-level={level}>
      {onPress ? <button type="button" className="wagon" aria-pressed={pressed} onClick={onPress}>{text}</button> : <span className="wagon">{text}</span>}
    </span>
  )
}
