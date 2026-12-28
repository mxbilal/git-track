import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'

let clock = Date.UTC(2026, 10, 1) / 1000

export class Repo {
  readonly path: string
  constructor(path?: string) {
    this.path = path ?? realpathSync(mkdtempSync(join(tmpdir(), 'git-track-')))
    mkdirSync(this.path, { recursive: true })
    this.git('init', '-q', '-b', 'main')
    this.git('config', 'user.name', 'Test Person')
    this.git('config', 'user.email', 'test@example.com')
    this.git('config', 'commit.gpgsign', 'false')
  }
  git(...args: string[]): string {
    clock += 3600
    const date = `${clock} +0000`
    return execFileSync('git', args, {
      cwd: this.path, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'],
      env: { ...process.env, GIT_AUTHOR_DATE: date, GIT_COMMITTER_DATE: date, GIT_MERGE_AUTOEDIT: 'no' }
    })
  }
  write(file: string, text: string): void {
    mkdirSync(dirname(join(this.path, file)), { recursive: true })
    writeFileSync(join(this.path, file), text)
  }
  commit(message: string, file = `${message.replace(/\W+/g, '-')}.txt`, text = message): string {
    this.write(file, text)
    this.git('add', '-A')
    this.git('commit', '-q', '-m', message)
    return this.git('rev-parse', 'HEAD').trim()
  }
  /** A pull request merged on GitHub with a merge commit */
  pullRequest(number: number, branch: string, title: string, into: string): void {
    this.git('switch', '-q', '-c', branch, into)
    this.commit(title)
    this.git('switch', '-q', into)
    this.git('merge', '-q', '--no-ff', '-m', `Merge pull request #${number} from team/${branch}\n\n${title}`, branch)
    this.git('branch', '-q', '-D', branch)
  }
  remove(): void {
    rmSync(this.path, { recursive: true, force: true })
  }
}

export function tempFolder(): string {
  return realpathSync(mkdtempSync(join(tmpdir(), 'git-track-folder-')))
}
