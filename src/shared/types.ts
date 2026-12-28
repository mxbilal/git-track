export type ProjectStatus = 'active' | 'paused' | 'finished'

export interface Stages {
  dev: string
  staging: string | null
  production: string
}

export interface ProjectChoice {
  status?: ProjectStatus
  /** null means the person said this project has only one branch */
  stages?: Stages | null
  hidden?: boolean
  snoozedUntil?: number
}

export type Look = 'light' | 'dark' | 'system'

export interface Settings {
  look: Look
  folders: string[]
  projects: Record<string, ProjectChoice>
  reminders: boolean
  reminderTimes: string[]
  quietDays: number
  waitingDays: number
  checkOnline: boolean
  openAtLogin: boolean
}

export interface BranchInfo {
  /** Full ref, such as refs/remotes/origin/develop */
  ref: string
  name: string
  remote: string | null
  sha: string
  date: number
  author: string
  subject: string
  upstream: string | null
  ahead: number
  behind: number
  /** Commits that are on no online copy */
  onlyHere: number
  /** Its commits look already merged online, only under other commit ids */
  merged: boolean
}

export interface ChangedFile {
  path: string
  kind: 'new' | 'changed' | 'deleted' | 'renamed' | 'conflict'
}

export interface CommitInfo {
  sha: string
  date: number
  author: string
  subject: string
}

export interface ProjectSnapshot {
  id: string
  name: string
  folder: string
  /** Path inside the chosen folder, without the project's own name */
  group: string
  git: boolean
  error: string | null
  branch: string | null
  webUrl: string | null
  hasRemote: boolean
  lastFetch: number | null
  lastActivity: number | null
  files: ChangedFile[]
  fileCount: number
  /** Newest edit among the changed files */
  filesChangedAt: number | null
  otherWorktrees: { path: string; branch: string | null; files: number }[]
  stashes: number
  branches: BranchInfo[]
  notPushed: number
  oldestNotPushed: number | null
  recent: CommitInfo[]
  /** Commits on any branch in each of the last weeks, oldest first; the last one is the past seven days */
  activity: { mine: number[]; others: number[] }
  /** Null when only a part of the history is on this computer */
  commits: number | null
  firstCommit: number | null
  suggested: Stages | null
  scannedAt: number
}

export interface ProjectSize {
  total: number
  /** The project's own files */
  files: number
  /** Git's own copy of the history */
  git: number
  /** Downloaded packages and build output */
  made: number
  fileCount: number
  languages: { name: string; bytes: number }[]
  at: number
}

export type ChangeKind = 'new' | 'fixed' | 'other'

export interface ReleaseItem {
  sha: string
  date: number
  author: string
  mine: boolean
  title: string
  kind: ChangeKind
  area: string | null
  pr: string | null
  tickets: string[]
  maybeLive: boolean
}

export interface Hop {
  from: string
  to: string
  items: ReleaseItem[]
  commits: number
  maybeLive: number
  oldest: number | null
  migrations: string[]
  envFiles: string[]
  dependencyFiles: string[]
  /** Work on the later branch that the earlier branch does not have */
  missing: CommitInfo[]
  sameContent: boolean
}

export interface ReleaseReport {
  toProduction: Hop
  toStaging: Hop | null
  stagingToProduction: Hop | null
  lastRelease: { date: number; tag: string | null }
}

export interface ReleaseSummary {
  waiting: number
  maybeLive: number
  oldest: number | null
  migrations: number
}

export type AttentionKind =
  | 'no-git'
  | 'no-online-copy'
  | 'error'
  | 'not-pushed'
  | 'not-committed'
  | 'waiting'
  | 'quiet'

export interface Attention {
  id: string
  projectId: string
  project: string
  kind: AttentionKind
  serious: boolean
  text: string
}

export interface AppState {
  settings: Settings
  projects: ProjectSnapshot[]
  summaries: Record<string, ReleaseSummary>
  attention: Attention[]
  sizes: Record<string, ProjectSize>
  /** Set while sizes are being counted */
  measuring: { done: number; total: number } | null
  scanning: boolean
  checking: string[]
  gitMissing: boolean
  /** Whether the last reminder really appeared; null when that is not known */
  reminderShown: boolean | null
  version: string
  platform: string
}

export interface FetchResult {
  id: string
  ok: boolean
  message: string | null
}
