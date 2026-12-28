import { readdir, readFile, stat } from 'node:fs/promises'
import { basename, dirname, join, relative, sep } from 'node:path'

export interface Found {
  path: string
  name: string
  folder: string
  group: string
  git: boolean
}

const SKIP = new Set([
  'node_modules', 'bower_components', 'vendor', 'Library', 'Applications', 'dist', 'build', 'out', 'target',
  'venv', '__pycache__', 'Pods', 'DerivedData', '$RECYCLE.BIN', 'System Volume Information', 'AppData'
])

const PROJECT_FILES = new Set([
  'package.json', 'pyproject.toml', 'requirements.txt', 'Cargo.toml', 'go.mod', 'pubspec.yaml', 'composer.json',
  'Gemfile', 'build.gradle', 'build.gradle.kts', 'settings.gradle', 'settings.gradle.kts', 'pom.xml', 'Package.swift'
])

const MAX_DEPTH = 4

/** Every project inside a chosen folder. Does not look inside a project once it is found. */
export async function findProjects(folder: string): Promise<Found[]> {
  const found: Found[] = []
  await walk(folder, 0)
  return found.sort((a, b) => a.path.localeCompare(b.path))

  function add(path: string, git: boolean): void {
    const inside = path === folder ? '' : relative(folder, dirname(path)).split(sep).join('/')
    found.push({ path, name: basename(path).trim(), folder, group: inside, git })
  }

  /** Says whether a Git project was found here or deeper. */
  async function walk(path: string, depth: number): Promise<boolean> {
    let entries
    try {
      entries = await readdir(path, { withFileTypes: true })
    } catch {
      return false
    }
    const dotGit = entries.find((e) => e.name === '.git')
    if (dotGit) {
      // A linked worktree is a second desk for a project, not a project of its own.
      if (dotGit.isFile() && (await isLinkedWorktree(join(path, '.git')))) return true
      add(path, true)
      return true
    }
    const looksLikeProject = entries.some(
      (e) => e.isFile() && (PROJECT_FILES.has(e.name) || /\.(sln|csproj)$/i.test(e.name))
    )
    let inner = false
    if (depth < MAX_DEPTH) {
      const children = entries.filter((e) => e.isDirectory() && !e.name.startsWith('.') && !SKIP.has(e.name))
      // A folder without Git that already looks like a project is searched only for Git projects.
      const before = found.length
      for (const child of children) inner = (await walk(join(path, child.name), depth + 1)) || inner
      if (looksLikeProject && !inner) found.splice(before)
    }
    if (looksLikeProject && !inner) add(path, false)
    return inner
  }
}

async function isLinkedWorktree(file: string): Promise<boolean> {
  try {
    if ((await stat(file)).size > 4096) return false
    return /[\\/]worktrees[\\/]/.test(await readFile(file, 'utf8'))
  } catch {
    return false
  }
}
