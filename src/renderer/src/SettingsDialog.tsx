import { Button } from '@astryxdesign/core/Button'
import { Dialog, DialogHeader } from '@astryxdesign/core/Dialog'
import { Switch } from '@astryxdesign/core/Switch'
import { FolderPlus } from 'lucide-react'
import { useState } from 'react'
import type { AppState, Look } from '../../shared/types'

export const BLOCKED = 'This computer blocks reminders from Git Track. Allow them under Notifications in your system settings.'

const LOOKS: [Look, string][] = [['light', 'Light'], ['dark', 'Dark'], ['system', 'Same as computer']]

export function SettingsDialog({ state, isOpen, onOpenChange }: { state: AppState; isOpen: boolean; onOpenChange: (open: boolean) => void }) {
  const { settings } = state
  const [tested, setTested] = useState<boolean | null | undefined>(undefined)
  const set = window.gitTrack.setSettings
  const hidden = Object.entries(settings.projects).filter(([, c]) => c.hidden)
  const bar = state.platform === 'darwin' ? 'menu bar' : 'taskbar corner'
  return (
    <Dialog isOpen={isOpen} onOpenChange={onOpenChange} width={560} purpose="info">
      <DialogHeader title="Settings" onOpenChange={onOpenChange} />
      <div className="settings">
        <section>
          <h2>Look</h2>
          <span className="switch switch-text" role="group" aria-label="Look">
            {LOOKS.map(([look, label]) => (
              <button key={look} type="button" aria-pressed={settings.look === look} onClick={() => void set({ look })}>{label}</button>
            ))}
          </span>
        </section>
        <section>
          <h2>Folders</h2>
          <ul className="lines">
            {settings.folders.map((f) => (
              <li key={f}>
                <span className="line-main path">{f}</span>
                <Button label="Remove" size="sm" variant="ghost" aria-label={`Remove ${f} from Git Track`} onClick={() => void window.gitTrack.removeFolder(f)} />
              </li>
            ))}
          </ul>
          <Button label="Add folder" size="sm" icon={<FolderPlus size={15} />} onClick={() => void window.gitTrack.chooseFolder()} />
        </section>
        <section>
          <h2>Reminders</h2>
          <Switch label="Remind me about projects that need me" labelPosition="start" labelSpacing="spread" value={settings.reminders} onChange={(v) => void set({ reminders: v })} />
          <div className="field-row">
            {settings.reminderTimes.map((time, i) => (
              <label key={i}>{i === 0 ? 'First' : 'Second'}
                <input type="time" value={time} onChange={(e) => e.target.value && void set({ reminderTimes: settings.reminderTimes.map((t, n) => (n === i ? e.target.value : t)) })} />
              </label>
            ))}
            <Days label="Quiet project after" value={settings.quietDays} onChange={(v) => void set({ quietDays: v })} />
            <Days label="Production is late after" value={settings.waitingDays} onChange={(v) => void set({ waitingDays: v })} />
          </div>
          <div className="actions">
            <Button label="Show a reminder now" size="sm" onClick={() => void window.gitTrack.testReminder().then(setTested)} />
            <span className="quiet" aria-live="polite">{tested === undefined ? '' : tested ? 'Sent.' : tested === false ? BLOCKED : 'If nothing appeared, allow Git Track under Notifications in your system settings.'}</span>
          </div>
        </section>
        <section>
          <h2>In the background</h2>
          <Switch label="Check online every 3 hours" description="Runs git fetch. Your files and branches are not touched." labelPosition="start" labelSpacing="spread" value={settings.checkOnline} onChange={(v) => void set({ checkOnline: v })} />
          <Switch label="Open Git Track when I log in" description={`Git Track stays in the ${bar} after you close the window.`} labelPosition="start" labelSpacing="spread" value={settings.openAtLogin} onChange={(v) => void set({ openAtLogin: v })} />
        </section>
        {hidden.length > 0 && (
          <section>
            <h2>Hidden projects</h2>
            <ul className="lines">
              {hidden.map(([id, choice]) => (
                <li key={id}><span className="line-main path">{id}</span><Button label="Show again" size="sm" variant="ghost" onClick={() => void window.gitTrack.setChoice(id, { ...choice, hidden: false })} /></li>
              ))}
            </ul>
          </section>
        )}
        <p className="quiet">Git Track {state.version}</p>
      </div>
    </Dialog>
  )
}

function Days({ label, value, onChange }: { label: string; value: number; onChange: (value: number) => void }) {
  return (
    <label>{label}
      <span className="days"><input type="number" min={1} max={365} defaultValue={value} onBlur={(e) => { const n = Number(e.target.value); if (n >= 1) onChange(n); else e.target.value = String(value) }} /> days</span>
    </label>
  )
}
