import { flushSync } from 'react-dom'

const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches

/**
 * Lets the browser move things from their old place to the new one.
 * "rows" moves each project by itself; "page" carries the project's name into the page title and back.
 */
export function glide(kind: 'rows' | 'page' | 'view', change: () => void, after?: () => void): void {
  if (calm() || document.visibilityState !== 'visible' || !document.startViewTransition) {
    flushSync(change)
    after?.()
    return
  }
  const root = document.documentElement
  root.dataset.glide = kind
  const run = document.startViewTransition(() => {
    flushSync(change)
    after?.()
  })
  // A new movement cuts off the one before it; that is fine, so both endings are treated the same.
  const end = () => {
    if (current === run) delete root.dataset.glide
  }
  current = run
  run.ready.catch(() => {})
  run.finished.then(end, end)
}
let current: ViewTransition | null = null

/** Marks the name in a list as the thing that becomes the page title. */
export function carry(id: string | null): void {
  for (const el of document.querySelectorAll<HTMLElement>('[data-carry]')) delete el.dataset.carry
  if (id) document.querySelector<HTMLElement>(`.page [data-name="${CSS.escape(id)}"]`)?.setAttribute('data-carry', '')
}
