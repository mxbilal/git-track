import type { Look, ProjectChoice, ProjectStatus, Settings, Stages } from './types'

export const DEFAULTS: Settings = {
  look: 'light',
  folders: [],
  projects: {},
  reminders: true,
  reminderTimes: ['10:00', '17:00'],
  quietDays: 30,
  waitingDays: 14,
  checkOnline: false,
  openAtLogin: false
}

const STATUSES: ProjectStatus[] = ['active', 'paused', 'finished']
const LOOKS: Look[] = ['light', 'dark', 'system']
const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const isRef = (v: unknown): v is string => typeof v === 'string' && /^refs\/(heads|remotes)\/[^\s~^:?*[\\]+$/.test(v) && !v.includes('..')
const days = (v: unknown, fallback: number) =>
  typeof v === 'number' && Number.isFinite(v) ? Math.min(365, Math.max(1, Math.round(v))) : fallback

export function readStages(value: unknown): Stages | null | undefined {
  if (value === null) return null
  if (!isObject(value) || !isRef(value.dev) || !isRef(value.production)) return undefined
  if (value.staging != null && !isRef(value.staging)) return undefined
  return { dev: value.dev, staging: (value.staging as string | null | undefined) ?? null, production: value.production }
}

export function readChoice(value: unknown): ProjectChoice {
  if (!isObject(value)) return {}
  const choice: ProjectChoice = {}
  if (STATUSES.includes(value.status as ProjectStatus)) choice.status = value.status as ProjectStatus
  const stages = readStages(value.stages)
  if (stages !== undefined) choice.stages = stages
  if (value.hidden === true) choice.hidden = true
  if (typeof value.snoozedUntil === 'number') choice.snoozedUntil = value.snoozedUntil
  return choice
}

/** Accepts anything, so a damaged or older settings file never stops the app. */
export function readSettings(value: unknown): Settings {
  const v = isObject(value) ? value : {}
  const times = Array.isArray(v.reminderTimes)
    ? [...new Set(v.reminderTimes.filter((t): t is string => typeof t === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(t)))].sort()
    : []
  return {
    look: LOOKS.includes(v.look as Look) ? (v.look as Look) : DEFAULTS.look,
    folders: Array.isArray(v.folders) ? [...new Set(v.folders.filter((f): f is string => typeof f === 'string' && f.length > 0))] : [],
    projects: isObject(v.projects) ? Object.fromEntries(Object.entries(v.projects).map(([id, c]) => [id, readChoice(c)])) : {},
    reminders: typeof v.reminders === 'boolean' ? v.reminders : DEFAULTS.reminders,
    reminderTimes: times.length ? times.slice(0, 4) : DEFAULTS.reminderTimes,
    quietDays: days(v.quietDays, DEFAULTS.quietDays),
    waitingDays: days(v.waitingDays, DEFAULTS.waitingDays),
    checkOnline: v.checkOnline === true,
    openAtLogin: v.openAtLogin === true
  }
}
