import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { dirname } from 'node:path'
import type { Worker } from 'node:worker_threads'
import type { AppState, ProjectSize } from '../shared/types'
import createWorker from './size-worker?nodeWorker'

const DAY = 86_400_000

/** Measures projects one after another in the background and remembers the answers between starts. */
export class Sizes {
  private known: Record<string, ProjectSize> = {}
  private queue: string[] = []
  private worker: Worker | null = null
  private done = 0

  constructor(private readonly file: string, private readonly changed: () => void) {}

  async load(): Promise<void> {
    try {
      const saved: unknown = JSON.parse(await readFile(this.file, 'utf8'))
      if (typeof saved !== 'object' || saved === null) return
      for (const [id, size] of Object.entries(saved)) if (isSize(size)) this.known[id] = size
    } catch {
      // Nothing saved yet, or not readable: everything is simply measured again.
    }
  }

  state(ids: string[]): Pick<AppState, 'sizes' | 'measuring'> {
    return {
      sizes: Object.fromEntries(ids.flatMap((id) => (this.known[id] ? [[id, this.known[id]]] : []))),
      measuring: this.worker ? { done: this.done, total: this.done + this.queue.length } : null
    }
  }

  /** Projects without a size go first, then the ones measured longest ago. */
  want(ids: string[], again = false): void {
    const old = ids.filter((id) => !this.queue.includes(id) && (again || Date.now() - (this.known[id]?.at ?? 0) > DAY))
    this.queue = [...this.queue, ...old.sort((a, b) => (this.known[a]?.at ?? 0) - (this.known[b]?.at ?? 0))]
    if (this.worker || this.queue.length === 0) return
    this.done = 0
    this.worker = createWorker({})
    this.worker.on('message', ({ id, size }: { id: string; size: ProjectSize }) => {
      this.known[id] = size
      this.next()
    })
    this.worker.on('error', () => this.next())
    this.worker.postMessage(this.queue[0])
    this.changed()
  }

  private next(): void {
    this.queue.shift()
    this.done++
    if (this.queue.length) this.worker?.postMessage(this.queue[0])
    else {
      void this.worker?.terminate()
      this.worker = null
      void this.save()
    }
    this.changed()
  }

  private async save(): Promise<void> {
    try {
      await mkdir(dirname(this.file), { recursive: true })
      await writeFile(`${this.file}.new`, JSON.stringify(this.known))
      await rename(`${this.file}.new`, this.file)
    } catch {
      // Sizes are only a convenience; they can be measured again.
    }
  }
}

function isSize(v: unknown): v is ProjectSize {
  const s = v as ProjectSize
  return typeof s === 'object' && s !== null && [s.total, s.files, s.git, s.made, s.fileCount, s.at].every((n) => typeof n === 'number') && Array.isArray(s.languages)
}
