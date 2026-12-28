import { tryGit } from './git'

export interface Me {
  name: string
  email: string
}

export async function whoAmI(cwd: string): Promise<Me> {
  const [name, email] = await Promise.all([
    tryGit(cwd, ['config', '--get', 'user.name']),
    tryGit(cwd, ['config', '--get', 'user.email'])
  ])
  return { name: name?.trim() ?? '', email: email?.trim().toLowerCase() ?? '' }
}

export function isMe(commit: { author: string; email: string }, me: Me): boolean {
  return (
    (!!me.email && commit.email.toLowerCase() === me.email) ||
    (!!me.name && commit.author.toLowerCase() === me.name.toLowerCase())
  )
}
