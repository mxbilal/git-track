import { Button } from '@astryxdesign/core/Button'
import { Selector } from '@astryxdesign/core/Selector'
import { Tab, TabList } from '@astryxdesign/core/TabList'
import { ArrowLeft, CloudDownload, ExternalLink, Folder } from 'lucide-react'
import { useEffect, useState } from 'react'
import type { AppState, ProjectChoice, ProjectSnapshot, ProjectStatus, ReleaseReport } from '../../shared/types'
import { About } from './About'
import { plural } from '../../shared/notes'
import { bytes, mainLanguage } from './overview'
import { Branches } from './Branches'
import { Release } from './Release'
import { stageName } from './stage'
import { StagesForm } from './StagesForm'
import { ago, date } from './time'
import { Track, type HopName } from './Track'
import { Work } from './Work'

type TabName = 'release' | 'work' | 'branches' | 'history' | 'about'

const DAY = 86_400_000
const STATUSES: { value: ProjectStatus; label: string; description: string }[] = [
  { value: 'active', label: 'Active', description: 'All reminders' },
  { value: 'paused', label: 'Paused', description: 'Only for work that could be lost' },
  { value: 'finished', label: 'Finished', description: 'No reminders' }
]

export function ProjectPage({ project, state, failure, onCheckOnline, backLabel, onBack }: {
  project: ProjectSnapshot
  state: AppState
  failure: string | null
  onCheckOnline: () => void
  backLabel: string
  onBack: () => void
}) {
  const choice: ProjectChoice = state.settings.projects[project.id] ?? {}
  const stages = choice.stages ?? null
  const gone = stages && [stages.dev, stages.staging, stages.production].filter((r) => r && !project.branches.some((b) => b.ref === r)).map((r) => stageName(r!))
  const onlineCount = project.branches.filter((b) => b.remote).length
  const canChoose = project.hasRemote && onlineCount > 1
  const [editing, setEditing] = useState(false)
  const [tab, setTab] = useState<TabName>(stages ? 'release' : 'work')
  const [hop, setHop] = useState<HopName>('toProduction')
  const report = useReport(project, stages && !gone?.length ? JSON.stringify(stages) : null)

  const setChoice = (change: ProjectChoice) => void window.gitTrack.setChoice(project.id, { ...choice, ...change })
  const quiet = project.lastActivity !== null && Date.now() - project.lastActivity > 90 * DAY
  const status = choice.status ?? (quiet ? 'paused' : 'active')

  const back = <button type="button" className="back" onClick={onBack}><ArrowLeft size={14} />{backLabel}</button>
  if (!project.git)
    return (
      <div className="content">
        {back}
        <header className="page-head"><h1>{project.name}</h1><FolderButton id={project.id} /></header>
        <p className="lead">This folder is not in Git, so there is no history and no online copy. If the disk fails, the work is gone.</p>
        <p>To start, open a terminal in the folder and run <code>git init</code>. If it is not a project of yours, take it off the list.</p>
        <div className="actions"><Button label="Hide this folder" onClick={() => setChoice({ hidden: true })} /></div>
        <About project={project} state={state} />
      </div>
    )

  const showForm = canChoose && (editing || choice.stages === undefined || !!gone?.length)
  return (
    <div className="content">
      {back}
      <header className="page-head">
        <h1>{project.name}</h1>
        <Selector label="Status" isLabelHidden size="sm" variant="ghost" options={STATUSES} value={status} onChange={(v) => setChoice({ status: v as ProjectStatus })} />
        <span className="grow" />
        <FolderButton id={project.id} />
        {project.webUrl && <Button label="Open online" size="sm" variant="ghost" icon={<ExternalLink size={15} />} onClick={() => void window.gitTrack.openWeb(project.id)} />}
        {project.hasRemote && <Button label="Check online" size="sm" variant="secondary" icon={<CloudDownload size={15} />} isLoading={state.checking.includes(project.id)} onClick={onCheckOnline} />}
      </header>
      <Facts project={project} state={state} />
      {project.error ? (
        <p className="lead">{project.error}</p>
      ) : (
        <>
          <Track project={project} stages={gone?.length ? null : stages} report={report} hop={hop} checking={state.checking.includes(project.id)} onHop={(h) => { setHop(h); setTab('release') }} />
          <p className="track-note">
            {failure ? <span className="warn">{failure} </span> : null}
            {project.hasRemote && <>Online branches as of {ago(project.lastFetch)}. </>}
            {report && <>Last release {ago(report.lastRelease.date)}{report.lastRelease.tag ? ` (${report.lastRelease.tag})` : ''}. </>}
            {canChoose && !showForm && <button type="button" className="link" onClick={() => setEditing(true)}>{stages ? 'Change branches' : 'Set up dev and production'}</button>}
          </p>
          {gone && gone.length > 0 && <p className="warn">These branches are gone: {gone.join(', ')}. Choose again.</p>}
          {showForm && (
            <StagesForm
              project={project}
              current={choice.stages}
              onSave={(s) => {
                setChoice({ stages: s })
                setEditing(false)
                setHop('toProduction')
                setTab(s ? 'release' : 'work')
              }}
              onCancel={choice.stages === undefined ? undefined : () => setEditing(false)}
            />
          )}
          <TabList value={tab} onChange={(v) => setTab(v as TabName)} hasDivider aria-label="Project details">
            {stages && !gone?.length && <Tab value="release" label="Going to production" />}
            <Tab value="work" label="On this computer" />
            <Tab value="branches" label="Branches" />
            <Tab value="history" label="Recent commits" />
            <Tab value="about" label="Size and activity" />
          </TabList>
          {tab === 'release' && stages && !gone?.length && <Release project={project} report={report} hop={hop} onHop={setHop} hasStaging={!!stages.staging} />}
          {tab === 'work' && <Work project={project} />}
          {tab === 'branches' && <Branches project={project} />}
          {tab === 'history' && <History project={project} />}
          {tab === 'about' && <About project={project} state={state} />}
        </>
      )}
    </div>
  )
}

function Facts({ project: p, state }: { project: ProjectSnapshot; state: AppState }) {
  const size = state.sizes[p.id]
  const facts = [
    mainLanguage(size),
    size && bytes(size.total),
    p.commits !== null && plural(p.commits, 'commit'),
    p.firstCommit && `started ${date(p.firstCommit)}`,
    p.branch && `on ${p.branch}`
  ].filter(Boolean)
  return facts.length > 0 && <p className="facts">{facts.join(', ')}</p>
}

function FolderButton({ id }: { id: string }) {
  return <Button label="Open folder" size="sm" variant="ghost" icon={<Folder size={15} />} onClick={() => void window.gitTrack.openFolder(id)} />
}

/** Asks again only when the chosen branches, or the commits on them, change. */
function useReport(project: ProjectSnapshot, stages: string | null): ReleaseReport | null {
  const [report, setReport] = useState<ReleaseReport | null>(null)
  const tips = project.branches.filter((b) => stages?.includes(`"${b.ref}"`)).map((b) => b.sha).join()
  useEffect(() => {
    if (!stages) return setReport(null)
    let current = true
    void window.gitTrack.release(project.id).then((r) => current && setReport(r))
    return () => {
      current = false
    }
  }, [project.id, stages, tips])
  return report
}

function History({ project }: { project: ProjectSnapshot }) {
  if (project.recent.length === 0) return <p className="lead">No commits yet.</p>
  return (
    <ul className="lines">
      {project.recent.map((c) => (
        <li key={c.sha}>
          <span className="line-main">{c.subject}</span>
          <span className="line-side">{c.author}</span>
          <span className="line-side line-date">{ago(c.date)}</span>
        </li>
      ))}
    </ul>
  )
}
