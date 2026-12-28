export function stageName(ref: string): string {
  return ref.startsWith('refs/remotes/') ? ref.split('/').slice(3).join('/') : ref.replace('refs/heads/', '')
}
