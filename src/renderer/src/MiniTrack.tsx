import type { Item } from './overview'

/** The project's railway line in small: this computer, then dev, then production. */
export function MiniTrack({ item, stages, checking }: { item: Item; stages: boolean; checking: boolean }) {
  const { p, release } = item
  if (!p.git) return <span className="mini" title="Not in Git"><i className="stop stop-here" /></span>
  const push = !p.hasRemote ? 'broken' : p.notPushed ? 'waiting' : 'clear'
  const words = [
    !p.hasRemote ? 'No online copy' : p.notPushed ? `${p.notPushed} not pushed` : 'All pushed',
    ...(stages ? [release ? (release.waiting ? `${release.waiting} waiting for production` : 'Production is up to date') : 'Counting what is waiting'] : [])
  ].join('. ')
  return (
    <span className="mini" role="img" aria-label={words} title={words} data-checking={checking || undefined}>
      <i className="stop stop-here" />
      <i className="line" data-level={push} />
      <i className={p.hasRemote ? 'stop' : 'stop stop-missing'} />
      {stages && (
        <>
          <i className="line" data-level={!release ? 'none' : release.waiting ? 'waiting' : 'clear'} />
          <i className="stop" />
        </>
      )}
    </span>
  )
}
