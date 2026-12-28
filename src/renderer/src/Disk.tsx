import { bytes } from './overview'

export type DiskParts = { files: number; git: number; made: number }

const PARTS = [
  { key: 'files', label: 'Your files' },
  { key: 'git', label: 'Git history' },
  { key: 'made', label: 'Packages and builds' }
] as const

/** What the space is used for. Packages and builds can usually be made again, so they stay grey. */
export function Disk({ size }: { size: DiskParts }) {
  const total = size.files + size.git + size.made
  return (
    <div className="disk">
      <div className="disk-bar" aria-hidden="true">
        {PARTS.map(({ key }) => size[key] > 0 && <span key={key} className={`key-${key}`} style={{ flexGrow: Math.max(size[key] / total, 0.008) }} />)}
      </div>
      <dl>
        {PARTS.map(({ key, label }) => (
          <div key={key}><dt><span className={`key key-${key}`} />{label}</dt><dd>{bytes(size[key])}</dd></div>
        ))}
      </dl>
    </div>
  )
}
