import type { AppState, FetchResult, ProjectChoice, ReleaseReport, Settings } from './types'

export interface GitTrackApi {
  state(): Promise<AppState>
  /** The project this window was opened for, such as from a reminder */
  startProject(): Promise<string | null>
  onState(listener: (state: AppState) => void): () => void
  onOpenProject(listener: (id: string | null) => void): () => void
  chooseFolder(): Promise<void>
  removeFolder(folder: string): Promise<void>
  refresh(): Promise<void>
  /** Counts the sizes again now, in the background */
  measure(): Promise<void>
  /** Runs "git fetch" for one project, or for all of them */
  checkOnline(id?: string): Promise<FetchResult[]>
  setChoice(id: string, choice: ProjectChoice): Promise<void>
  setSettings(change: Partial<Settings>): Promise<void>
  release(id: string): Promise<ReleaseReport | null>
  openFolder(id: string): Promise<void>
  openWeb(id: string, page?: { commit?: string; pr?: string }): Promise<void>
  copy(text: string): Promise<void>
  testReminder(): Promise<boolean | null>
}
