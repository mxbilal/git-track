import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { availableParallelism } from 'node:os'
import { join } from 'node:path'

export class GitError extends Error {
  readonly code: number | null
  constructor(message: string, code: number | null) {
    super(message)
    this.code = code
  }
}

let cachedBinary: string | null | undefined

/** Apps opened from the Dock or Start menu often get a short PATH, so the usual places are checked too. */
export function findGit(): string | null {
  if (cachedBinary !== undefined) return cachedBinary
  const windows = process.platform === 'win32'
  const name = windows ? 'git.exe' : 'git'
  const usual = windows
    ? [process.env.ProgramFiles, process.env['ProgramFiles(x86)'], join(process.env.LOCALAPPDATA ?? '', 'Programs')]
        .filter((p): p is string => !!p)
        .map((p) => join(p, 'Git', 'cmd'))
    : ['/opt/homebrew/bin', '/usr/local/bin', '/usr/bin']
  // Only absolute PATH entries: a relative one could pick up a planted git.exe.
  const fromPath = (process.env.PATH ?? '')
    .split(windows ? ';' : ':')
    .filter((p) => (windows ? /^[a-z]:\\/i.test(p) : p.startsWith('/')))
  cachedBinary = [...fromPath, ...usual].map((p) => join(p, name)).find((p) => existsSync(p)) ?? null
  return cachedBinary
}

export function forgetGit(): void {
  cachedBinary = undefined
}

const MAX_RUNNING = Math.min(12, Math.max(4, availableParallelism() - 2))
let running = 0
const queue: (() => void)[] = []

async function slot(): Promise<void> {
  if (running < MAX_RUNNING) {
    running++
    return
  }
  await new Promise<void>((resolve) => queue.push(resolve))
}

function release(): void {
  const next = queue.shift()
  if (next) next()
  else running--
}

/** The only commands this app may run. None of them can change commits, files or anything online. */
const ALLOWED = new Set([
  'status', 'for-each-ref', 'rev-list', 'log', 'diff', 'merge-base', 'remote', 'config',
  'rev-parse', 'worktree', 'stash', 'patch-id', 'fetch'
])

function assertReadOnly(args: string[]): void {
  const [command, sub] = args
  const ok =
    ALLOWED.has(command) &&
    (command !== 'worktree' || sub === 'list') &&
    (command !== 'stash' || sub === 'list') &&
    (command !== 'remote' || sub === undefined || sub === 'get-url') &&
    (command !== 'config' || sub === '--get')
  if (!ok) throw new Error(`Git Track does not run "git ${command} ${sub ?? ''}"`)
}

export interface GitOptions {
  timeout?: number
  input?: string
}

export async function git(cwd: string, args: string[], options: GitOptions = {}): Promise<string> {
  assertReadOnly(args)
  const binary = findGit()
  if (!binary) throw new GitError('Git is not installed', null)
  await slot()
  try {
    return await run(binary, cwd, args, options)
  } finally {
    release()
  }
}

function run(binary: string, cwd: string, args: string[], { timeout = 30_000, input }: GitOptions): Promise<string> {
  return new Promise((resolve, reject) => {
    const child = spawn(
      binary,
      [
        '--no-optional-locks',
        '--no-pager',
        // A project's own settings must not start other programs just because it is being looked at.
        '-c', 'core.fsmonitor=false',
        '-c', `core.hooksPath=${process.platform === 'win32' ? 'NUL' : '/dev/null'}`,
        '-c', 'core.quotepath=false',
        '-c', 'log.showSignature=false',
        '-c', 'color.ui=false',
        '-c', 'core.longpaths=true',
        ...args
      ],
      {
        cwd,
        windowsHide: true,
        stdio: ['pipe', 'pipe', 'pipe'],
        env: {
          ...process.env,
          LC_ALL: 'C',
          GIT_TERMINAL_PROMPT: '0',
          GCM_INTERACTIVE: 'never',
          SSH_ASKPASS_REQUIRE: 'never',
          GIT_ASKPASS: '',
          SSH_ASKPASS: ''
        }
      }
    )
    const out: Buffer[] = []
    let size = 0
    let err = ''
    let timedOut = false
    const timer = setTimeout(() => {
      timedOut = true
      child.kill()
    }, timeout)
    child.stdout.on('data', (chunk: Buffer) => {
      size += chunk.length
      if (size > 64 * 1024 * 1024) child.kill()
      else out.push(chunk)
    })
    child.stderr.on('data', (chunk: Buffer) => {
      if (err.length < 4000) err += chunk.toString()
    })
    child.stdin.on('error', () => {})
    child.stdin.end(input ?? '')
    child.on('error', (e) => {
      clearTimeout(timer)
      reject(new GitError(e.message, null))
    })
    child.on('close', (code) => {
      clearTimeout(timer)
      if (code === 0) resolve(Buffer.concat(out).toString('utf8'))
      else reject(new GitError(timedOut ? 'Git took too long' : err.trim() || `git ${args[0]} failed`, code))
    })
  })
}

export async function tryGit(cwd: string, args: string[], options?: GitOptions): Promise<string | null> {
  try {
    return await git(cwd, args, options)
  } catch {
    return null
  }
}

/** Turns a remote address into a page to open. Never returns a login or token that was stored in it. */
export function webAddress(remote: string): string | null {
  const value = remote.trim()
  const ssh = /^(?:ssh:\/\/)?(?:[^@/\s]+@)([^:/\s]+)(?::\d+\/|[:/])(.+?)(?:\.git)?\/?$/.exec(value)
  if (ssh && !/^https?:/i.test(value)) return clean(ssh[1], ssh[2])
  const http = /^https?:\/\/(?:[^@/\s]+@)?([^/\s]+)\/(.+?)(?:\.git)?\/?$/i.exec(value)
  return http ? clean(http[1], http[2]) : null

  function clean(host: string, path: string): string | null {
    // Work accounts are often set up as github.com-work in the SSH settings.
    const known = /^(github\.com|gitlab\.com|bitbucket\.org)-/i.exec(host)
    const url = `https://${known ? known[1] : host}/${path}`
    try {
      return new URL(url).toString()
    } catch {
      return null
    }
  }
}
