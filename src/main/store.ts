import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { dirname } from 'node:path'
import { DEFAULTS, readSettings } from '../shared/settings'
import type { Settings } from '../shared/types'

interface Saved {
  settings: Settings
  lastReminder: string | null
  reminderShown: boolean | null
}

export class Store {
  settings: Settings = DEFAULTS
  lastReminder: string | null = null
  reminderShown: boolean | null = null
  private writing: Promise<void> = Promise.resolve()

  constructor(private readonly file: string) {}

  async load(): Promise<void> {
    let text: string
    try {
      text = await readFile(this.file, 'utf8')
    } catch {
      return
    }
    try {
      const saved = JSON.parse(text) as Partial<Saved>
      this.settings = readSettings(saved.settings)
      this.reminderShown = typeof saved.reminderShown === 'boolean' ? saved.reminderShown : null
      this.lastReminder = typeof saved.lastReminder === 'string' ? saved.lastReminder : null
    } catch {
      // Keep the damaged file, so the choices in it are not lost for good.
      await rename(this.file, `${this.file}.damaged`).catch(() => {})
    }
  }

  save(): Promise<void> {
    const { settings, lastReminder, reminderShown } = this
    const text = JSON.stringify({ settings, lastReminder, reminderShown } satisfies Saved, null, 2)
    this.writing = this.writing.catch(() => {}).then(async () => {
      await mkdir(dirname(this.file), { recursive: true })
      await writeFile(`${this.file}.new`, text)
      await rename(`${this.file}.new`, this.file)
    })
    return this.writing
  }
}
