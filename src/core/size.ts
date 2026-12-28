import { lstatSync, readdirSync } from 'node:fs'
import { extname, join } from 'node:path'
import type { ProjectSize } from '../shared/types'

/** Folders that tools fill by themselves: downloaded packages and build output. */
const MADE = new Set([
  'node_modules', 'bower_components', 'dist', 'build', 'out', 'target', 'coverage', '.next', '.nuxt', '.svelte-kit',
  '.output', '.turbo', '.cache', '.parcel-cache', '.vite', '.gradle', '.cxx', '.dart_tool', '.expo', 'Pods', 'DerivedData',
  '.venv', 'venv', '__pycache__', '.pytest_cache', '.mypy_cache', '.ruff_cache', '.tox'
])

const LANGUAGES: Record<string, string> = {
  ts: 'TypeScript', tsx: 'TypeScript', mts: 'TypeScript', cts: 'TypeScript', js: 'JavaScript', jsx: 'JavaScript', mjs: 'JavaScript',
  cjs: 'JavaScript', py: 'Python', kt: 'Kotlin', kts: 'Kotlin', java: 'Java', swift: 'Swift', dart: 'Dart', go: 'Go', rs: 'Rust',
  php: 'PHP', rb: 'Ruby', cs: 'C#', c: 'C', h: 'C', cpp: 'C++', cc: 'C++', hpp: 'C++', m: 'Objective-C', mm: 'Objective-C',
  css: 'CSS', scss: 'CSS', sass: 'CSS', less: 'CSS', html: 'HTML', vue: 'Vue', svelte: 'Svelte', astro: 'Astro', sql: 'SQL',
  sh: 'Shell', bash: 'Shell', zsh: 'Shell', ps1: 'PowerShell', tf: 'Terraform', lua: 'Lua', ex: 'Elixir', exs: 'Elixir', scala: 'Scala'
}

/** Bigger code files are almost always generated or bundled, so they do not count towards the language. */
const LONGEST_CODE = 512 * 1024

type Part = 'files' | 'git' | 'made'

/**
 * Adds up what a project takes on the disk. It only looks at names and sizes, never inside files.
 * It works without pauses, so it belongs in a worker; "breathe" is called now and then to let the disk rest.
 */
export function measure(root: string, breathe: () => void = () => {}): ProjectSize {
  const bytes: Record<Part, number> = { files: 0, git: 0, made: 0 }
  const languages = new Map<string, number>()
  const linked = new Set<string>()
  const todo: [string, Part][] = [[root, 'files']]
  let fileCount = 0
  let seen = 0
  while (todo.length) {
    const [folder, part] = todo.pop()!
    let entries
    try {
      entries = readdirSync(folder, { withFileTypes: true })
    } catch {
      continue
    }
    if (++seen % 200 === 0) breathe()
    for (const e of entries) {
      const path = join(folder, e.name)
      if (e.isDirectory()) {
        todo.push([path, part !== 'files' ? part : e.name === '.git' ? 'git' : MADE.has(e.name) ? 'made' : 'files'])
      } else if (e.isFile()) {
        let info
        try {
          info = lstatSync(path)
        } catch {
          continue
        }
        if (info.nlink > 1) {
          // One file can appear under several names but takes its space only once.
          const key = `${info.dev}:${info.ino}`
          if (linked.has(key)) continue
          linked.add(key)
        }
        // Windows does not report blocks, so the plain size stands in.
        bytes[part] += info.blocks === undefined ? info.size : info.blocks * 512
        if (part !== 'files') continue
        fileCount++
        const language = LANGUAGES[extname(e.name).slice(1).toLowerCase()]
        if (language && info.size <= LONGEST_CODE && !/\.min\.(js|css)$/i.test(e.name))
          languages.set(language, (languages.get(language) ?? 0) + info.size)
      }
    }
  }
  return {
    total: bytes.files + bytes.git + bytes.made,
    ...bytes,
    fileCount,
    languages: [...languages].map(([name, size]) => ({ name, bytes: size })).sort((a, b) => b.bytes - a.bytes).slice(0, 8),
    at: Date.now()
  }
}
