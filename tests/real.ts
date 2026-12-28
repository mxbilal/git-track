// Reads real projects and prints numbers only. It changes nothing.
// Run: node --import ./tests/real-hooks.mjs tests/real.ts <folder>
// Add "<project> <dev> <production>" to compare two online branches of one project.
import { findProjects } from '../src/core/discover'
import { releaseReport } from '../src/core/release'
import { takeSnapshot } from '../src/core/snapshot'

const [root, name, dev, production] = process.argv.slice(2)
const start = Date.now()
const found = await findProjects(root)
await Promise.all(
  found.map(async (f) => {
    const s = await takeSnapshot(f)
    const merged = s.branches.filter((b) => b.merged).length
    console.log(`${f.group}/${f.name}`, { git: s.git, error: s.error, files: s.fileCount, notPushed: s.notPushed, merged, online: s.hasRemote })
  })
)
console.log(`${found.length} projects in ${Date.now() - start} ms`)

const project = found.find((f) => f.name === name)
if (project && dev && production) {
  const ref = (branch: string) => `refs/remotes/origin/${branch}`
  const { toProduction: hop, lastRelease } = await releaseReport(project.path, { dev: ref(dev), staging: null, production: ref(production) })
  console.log({ changes: hop.items.length, commits: hop.commits, maybeLive: hop.maybeLive, migrations: hop.migrations.length, missing: hop.missing.length, lastRelease })
}
