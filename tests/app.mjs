// Clicks through the built app with throwaway projects. Run: npm run test:app
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { _electron } from 'playwright'

const base = realpathSync(mkdtempSync(join(tmpdir(), 'git-track-app-')))
const projects = join(base, 'projects')
const git = (cwd, ...args) => execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim()
const make = (name) => {
  const path = join(projects, name)
  mkdirSync(path, { recursive: true })
  git(path, 'init', '-q', '-b', 'main')
  for (const [k, v] of [['user.name', 'Test Person'], ['user.email', 'test@example.com'], ['commit.gpgsign', 'false']]) git(path, 'config', k, v)
  return path
}
const commit = (cwd, message) => {
  writeFileSync(join(cwd, `${message.replace(/\W+/g, '-')}.txt`), message)
  git(cwd, 'add', '-A')
  git(cwd, 'commit', '-q', '-m', message)
}
const online = join(base, 'online.git')
git(base, 'init', '-q', '--bare', '-b', 'main', online)
const shop = make('shop')
commit(shop, 'first')
git(shop, 'remote', 'add', 'origin', online)
git(shop, 'push', '-q', '-u', 'origin', 'main')
git(shop, 'switch', '-q', '-c', 'develop')
commit(shop, 'feat(cart): save for later')
commit(shop, 'fix: wrong total')
git(shop, 'push', '-q', '-u', 'origin', 'develop')
commit(make('lonely'), 'only here')
mkdirSync(join(projects, 'loose'))
writeFileSync(join(projects, 'loose', 'package.json'), '{}')

const data = join(base, 'data')
const app = await _electron.launch({ colorScheme: null, args: ['.'], env: { ...process.env, GIT_TRACK_DATA: data } })
let failed = null
const clipboardBefore = await app.evaluate(({ clipboard }) => clipboard.readText())
try {
  const page = await app.firstWindow()
  page.setDefaultTimeout(8000)
  const errors = []
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
  page.on('pageerror', (e) => errors.push(String(e)))
  const step = (name) => console.log('ok ', name)
  const row = (name) => page.locator('.sidebar .row', { hasText: name })
  const wagons = () => page.locator('.wagon').allInnerTexts()
  const saved = () => JSON.parse(readFileSync(join(data, 'git-track.json'), 'utf8')).settings

  await app.evaluate(({ dialog }, folder) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [folder] }) }, projects)
  await page.getByRole('button', { name: 'Choose a folder' }).click()
  for (const name of ['shop', 'lonely']) await row(name).waitFor()
  await page.getByRole('button', { name: 'Not in Git' }).first().click()
  await row('loose').waitFor()
  await page.getByRole('heading', { name: 'All projects' }).waitFor()
  step('one folder brings in every project inside it')

  const names = () => page.locator('.project .name').allInnerTexts()
  const settled = () => page.waitForFunction(() => !document.documentElement.dataset.glide)
  const chip = (name) => page.locator('.chip', { hasText: name })
  await page.waitForFunction(async () => { const s = await window.gitTrack.state(); return !s.measuring && Object.keys(s.sizes).length === 3 })
  assert.match(await page.locator('.projects tbody tr', { hasText: 'shop' }).locator('.col-size').innerText(), /^\d+ KB$/)
  assert.match(await page.locator('.summary .figure').first().innerText(), /^4 in the last 4 weeks/)
  step('sizes and commits are counted')

  await chip('Not in Git').click()
  await settled()
  assert.deepEqual(await names(), ['loose'])
  await page.getByRole('button', { name: 'Clear' }).click()
  await settled()
  await page.locator('.projects th button', { hasText: 'Project' }).click()
  await settled()
  assert.deepEqual(await names(), ['lonely', 'loose', 'shop'])
  await page.locator('.projects th button', { hasText: 'Project' }).click()
  await settled()
  assert.deepEqual(await names(), ['shop', 'loose', 'lonely'])
  await page.getByPlaceholder('Find a project').fill('lone')
  assert.deepEqual(await names(), ['lonely'])
  await page.getByPlaceholder('Find a project').fill('')
  await page.getByRole('button', { name: 'Cards' }).click()
  await settled()
  assert.equal(await page.locator('.card').count(), 3)
  step('filters, sorting, search and cards work')

  await page.locator('.name', { hasText: 'shop' }).click()
  await page.getByRole('heading', { name: 'shop' }).waitFor()
  await page.locator('.back').click()
  await page.getByRole('heading', { name: 'All projects' }).waitFor()
  await settled()
  step('a project opens from the list, and back returns to it')

  await row('shop').click()
  await page.getByText('Which branches does this project use?').waitFor()
  await page.getByRole('button', { name: 'Save branches' }).click()
  await page.getByText('Save for later').waitFor()
  assert.deepEqual(await wagons(), ['All pushed', '2 waiting'])
  step('choosing branches shows what is waiting for production')

  await page.getByRole('button', { name: 'Copy release notes' }).click()
  await page.getByRole('button', { name: 'Copied' }).waitFor()
  const notes = await app.evaluate(({ clipboard }) => clipboard.readText())
  assert.equal(notes, '## shop: going to production\n\n### New\n\n- Save for later\n\n### Fixed\n\n- Wrong total\n')
  step('release notes are copied')

  // Someone else releases to production: the app only learns this by checking online.
  const other = join(base, 'other')
  git(base, 'clone', '-q', online, other)
  git(other, 'push', '-q', 'origin', 'origin/develop:main')
  const before = [git(shop, 'status', '--porcelain'), git(shop, 'rev-parse', 'HEAD'), git(shop, 'branch')]
  await page.locator('.page').getByRole('button', { name: 'Check online' }).click()
  await page.getByText('Nothing is waiting.').waitFor()
  assert.deepEqual([git(shop, 'status', '--porcelain'), git(shop, 'rev-parse', 'HEAD'), git(shop, 'branch')], before)
  step('checking online finds a release and leaves the work alone')

  commit(shop, 'feat: gift cards')
  writeFileSync(join(shop, 'draft.txt'), 'x')
  await page.getByRole('button', { name: 'Refresh' }).click()
  await page.getByText('1 not pushed').first().waitFor()
  await page.getByRole('tab', { name: 'On this computer' }).or(page.getByRole('button', { name: 'On this computer' })).click()
  await page.getByText('draft.txt').waitFor()
  step('new commits and files show after a refresh')

  rmSync(online, { recursive: true })
  await page.locator('.page').getByRole('button', { name: 'Check online' }).click()
  await page.locator('.track-note .warn').waitFor()
  step(`a failed check says why: ${await page.locator('.track-note .warn').innerText()}`)

  await row('Needs you').click()
  await page.getByRole('heading', { name: '2 projects need you' }).or(page.getByRole('heading', { name: '3 projects need you' })).waitFor()
  await page.getByRole('button', { name: 'Hide loose' }).click()
  await row('loose').waitFor({ state: 'detached' })
  await page.getByRole('button', { name: 'Remind me about lonely in a week' }).click()
  await page.getByRole('heading', { name: 'Nothing needs you' }).waitFor()
  step('hide and remind later work')

  const isDark = () => page.evaluate(() => matchMedia('(prefers-color-scheme: dark)').matches)
  const themeIs = (dark) => app.evaluate(({ nativeTheme }, want) => nativeTheme.shouldUseDarkColors === want, dark)
  assert.equal(await themeIs(false), true)
  await page.getByRole('button', { name: 'Dark look' }).click()
  await page.getByRole('button', { name: 'Light look' }).waitFor()
  assert.equal(await themeIs(true), true)
  assert.equal(await isDark(), true)
  assert.equal(saved().look, 'dark')
  await page.getByRole('button', { name: 'Settings' }).click()
  await page.getByRole('button', { name: 'Light', exact: true }).click()
  await page.waitForFunction(() => !matchMedia('(prefers-color-scheme: dark)').matches)
  await page.keyboard.press('Escape')
  step('the look is light at first, and can be changed')

  const settings = saved()
  assert.deepEqual(settings.folders, [projects])
  assert.equal(settings.projects[shop].stages.production, 'refs/remotes/origin/main')
  assert.equal(settings.projects[join(projects, 'loose')].hidden, true)
  step('choices are saved')

  const outside = await page.evaluate(async () => {
    const tries = [() => window.gitTrack.openFolder('/etc'), () => window.gitTrack.setChoice('/etc', {}), () => window.gitTrack.release('../x')]
    return Promise.all(tries.map((t) => t().then(() => 'allowed', () => 'refused')))
  })
  assert.deepEqual(outside, ['refused', 'refused', 'refused'])
  assert.equal(await page.evaluate(() => typeof window.require), 'undefined')
  step('the page cannot reach folders that are not projects')
  assert.deepEqual(errors, [])

  const closed = page.waitForEvent('close')
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].close())
  await closed
  assert.equal(await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().length), 0)
  const reopened = app.waitForEvent('window')
  await app.evaluate(({ app }) => app.emit('activate'))
  const second = await reopened
  await second.locator('.card').nth(1).waitFor()
  assert.equal(await second.locator('.card').count(), 2)
  step('closing keeps the app running, and it opens again with everything in place')
} catch (e) {
  failed = e
  console.error(e)
}
await app.evaluate(({ clipboard }, text) => clipboard.writeText(text), clipboardBefore).catch(() => {})
await app.evaluate(({ app }) => app.exit(0)).catch(() => {})
try {
  rmSync(base, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 })
} catch (e) {
  console.warn('The test folder could not be removed:', e.message)
}
if (failed) process.exit(1)
console.log('All app checks passed')
