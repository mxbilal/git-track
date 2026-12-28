import { join } from 'node:path'
import { app, BrowserWindow, clipboard, dialog, ipcMain, Menu, nativeImage, nativeTheme, Notification, powerMonitor, session, shell, Tray } from 'electron'
import { dueReminder, reminderText } from '../core/attention'
import { readChoice, readSettings } from '../shared/settings'
import type { AppState } from '../shared/types'
import { Engine } from './engine'
import { Sizes } from './sizes'
import { Store } from './store'

const MINUTE = 60_000
const isMac = process.platform === 'darwin'
const resources = app.isPackaged ? process.resourcesPath : join(app.getAppPath(), 'resources')

app.setAppUserModelId('com.mxbilal.gittrack')
// Lets a test run beside the real app with its own settings.
if (process.env.GIT_TRACK_DATA && !app.isPackaged) app.setPath('userData', process.env.GIT_TRACK_DATA)

let window: BrowserWindow | null = null
let tray: Tray | null = null
/** The project a new window should open with */
let startProject: string | null = null
let store: Store
let engine: Engine
let openReminder: Notification | null = null

if (!app.requestSingleInstanceLock()) app.quit()
else {
  app.on('second-instance', () => showWindow())
  void app.whenReady().then(start)
}

async function start(): Promise<void> {
  store = new Store(join(app.getPath('userData'), 'git-track.json'))
  await store.load()
  nativeTheme.themeSource = store.settings.look
  nativeTheme.on('updated', () => window && !window.isDestroyed() && window.setBackgroundColor(background()))
  const sizes = new Sizes(join(app.getPath('userData'), 'sizes.json'), announce)
  await sizes.load()
  engine = new Engine(store, sizes, { version: app.getVersion(), platform: process.platform }, announce)
  session.defaultSession.setPermissionRequestHandler((_c, _p, answer) => answer(false))
  Menu.setApplicationMenu(isMac ? macMenu() : null)
  connect()
  makeTray()
  if (!app.getLoginItemSettings().wasOpenedAtLogin && !process.argv.includes('--hidden')) showWindow()
  void engine.refresh()

  setInterval(() => Date.now() - engine.lastScan > 10 * MINUTE && void engine.refresh(), MINUTE)
  setInterval(() => store.settings.checkOnline && void engine.checkOnline(engine.state().projects.map((p) => p.id)), 180 * MINUTE)
  setInterval(() => void remind(), MINUTE / 2)
  powerMonitor.on('resume', () => void engine.refresh())
  app.on('activate', () => showWindow())
  app.on('window-all-closed', () => {})
}

let announceTimer: NodeJS.Timeout | null = null
/** Many projects finish within the same moment, so updates are sent at most ten times a second. */
function announce(): void {
  announceTimer ??= setTimeout(() => {
    announceTimer = null
    const state = engine.state()
    if (window && !window.isDestroyed()) window.webContents.send('state', state)
    updateTray(state)
  }, 100)
}

function showWindow(projectId?: string | null): void {
  if (!window || window.isDestroyed()) {
    startProject = projectId ?? null
    window = makeWindow()
  }
  if (window.isMinimized()) window.restore()
  window.show()
  window.focus()
  if (projectId !== undefined) window.webContents.send('open-project', projectId)
  if (Date.now() - engine.lastScan > MINUTE) void engine.refresh()
}

const background = () => (nativeTheme.shouldUseDarkColors ? '#141b20' : '#f2f5f7')

function makeWindow(): BrowserWindow {
  const w = new BrowserWindow({
    width: 1280, height: 840, minWidth: 820, minHeight: 560, show: false, title: 'Git Track',
    titleBarStyle: isMac ? 'hiddenInset' : 'default',
    backgroundColor: background(),
    icon: isMac ? undefined : join(resources, 'icon.png'),
    webPreferences: { preload: join(import.meta.dirname, '../preload/index.cjs'), sandbox: true, contextIsolation: true, nodeIntegration: false }
  })
  // Git Track stays in the menu bar for its reminders, but the window's memory is given back.
  w.on('closed', () => (window = null))
  w.on('focus', () => Date.now() - engine.lastScan > MINUTE && void engine.refresh())
  w.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  w.webContents.on('will-navigate', (e, url) => {
    if (url !== w.webContents.getURL()) e.preventDefault()
  })
  if (process.env.ELECTRON_RENDERER_URL && !app.isPackaged) void w.loadURL(process.env.ELECTRON_RENDERER_URL)
  else void w.loadFile(join(import.meta.dirname, '../renderer/index.html'))
  return w
}

function makeTray(): void {
  const image = nativeImage.createFromPath(join(resources, isMac ? 'trayTemplate.png' : 'tray.png'))
  tray = new Tray(image)
  tray.setToolTip('Git Track')
  if (!isMac) tray.on('click', () => showWindow())
  updateTray(engine.state())
}

function updateTray(state: AppState): void {
  if (!tray) return
  const count = new Set(state.attention.map((a) => a.projectId)).size
  if (isMac) tray.setTitle(count ? ` ${count}` : '')
  tray.setToolTip(count ? `Git Track: ${count} ${count === 1 ? 'project needs' : 'projects need'} you` : 'Git Track')
  const first = state.attention.filter((a, i, all) => all.findIndex((b) => b.projectId === a.projectId) === i).slice(0, 6)
  tray.setContextMenu(
    Menu.buildFromTemplate([
      ...first.map((a) => ({
        label: `${a.project}: ${a.text}`.replace(/&/g, '&&').slice(0, 90),
        click: () => showWindow(a.projectId)
      })),
      ...(first.length ? [{ type: 'separator' as const }] : [{ label: 'Nothing needs you', enabled: false }]),
      { label: 'Open Git Track', click: () => showWindow() },
      { label: 'Refresh', click: () => void engine.refresh() },
      { type: 'separator' },
      { label: 'Quit Git Track', click: () => app.quit() }
    ])
  )
}

function macMenu(): Menu {
  return Menu.buildFromTemplate([
    { role: 'appMenu' },
    { label: 'File', submenu: [
      { label: 'Add folder…', accelerator: 'Cmd+O', click: () => void chooseFolder() },
      { label: 'Refresh', accelerator: 'Cmd+R', click: () => void engine.refresh() },
      { type: 'separator' },
      { role: 'close' }
    ] },
    { role: 'editMenu' },
    { role: 'windowMenu' }
  ])
}

async function remind(): Promise<void> {
  const { settings } = store
  if (!settings.reminders || !settings.folders.length) return
  const key = dueReminder(new Date(), settings.reminderTimes, store.lastReminder)
  if (!key) return
  store.lastReminder = key
  await store.save()
  await engine.refresh()
  const text = reminderText(engine.state().attention)
  if (text) await notify(text.title, text.body, engine.state().attention[0]?.projectId ?? null)
}

async function notify(title: string, body: string, projectId: string | null): Promise<boolean | null> {
  const shown = await show(title, body, projectId)
  store.reminderShown = shown
  await store.save()
  announce()
  return shown
}

/** True when it appeared, false when the system refused, null when the system did not say. */
function show(title: string, body: string, projectId: string | null): Promise<boolean | null> {
  if (!Notification.isSupported()) return Promise.resolve(false)
  return new Promise((resolve) => {
    const n = new Notification({ title, body })
    openReminder = n // kept, or it could be cleaned up before it is clicked
    n.on('click', () => showWindow(projectId))
    n.on('show', () => resolve(true))
    n.on('failed', () => resolve(false))
    setTimeout(() => resolve(null), 4000)
    openReminder.show()
  })
}

async function chooseFolder(): Promise<void> {
  showWindow()
  const result = await dialog.showOpenDialog(window!, {
    title: 'Choose a folder with your projects', buttonLabel: 'Add folder', properties: ['openDirectory', 'multiSelections']
  })
  if (result.canceled) return
  store.settings = readSettings({ ...store.settings, folders: [...store.settings.folders, ...result.filePaths] })
  await store.save()
  await engine.refresh()
}

function connect(): void {
  const handle = (channel: string, action: (...args: any[]) => unknown) =>
    ipcMain.handle(channel, (event, ...args) => {
      if (event.sender !== window?.webContents) throw new Error('Unknown sender')
      return action(...args)
    })
  const known = (id: unknown) => {
    const project = typeof id === 'string' ? engine.project(id) : undefined
    if (!project) throw new Error('Unknown project')
    return project
  }

  handle('state', () => engine.state())
  handle('start-project', () => {
    const id = startProject
    startProject = null
    return id
  })
  handle('choose-folder', chooseFolder)
  handle('remove-folder', async (folder: unknown) => {
    store.settings = { ...store.settings, folders: store.settings.folders.filter((f) => f !== folder) }
    await store.save()
    await engine.refresh()
  })
  handle('refresh', () => engine.refresh())
  handle('measure', () => engine.measure(true))
  handle('check-online', (id?: unknown) =>
    engine.checkOnline(id === undefined ? engine.state().projects.map((p) => p.id) : [known(id).id]))
  handle('set-choice', async (id: unknown, choice: unknown) => {
    const project = known(id)
    store.settings = { ...store.settings, projects: { ...store.settings.projects, [project.id]: readChoice(choice) } }
    await store.save()
    await engine.rescan(project.id)
  })
  handle('set-settings', async (change: unknown) => {
    const next = readSettings({ ...store.settings, ...(change as object) })
    // Folders are only added through the system's own folder window.
    store.settings = { ...next, folders: store.settings.folders, projects: store.settings.projects }
    nativeTheme.themeSource = next.look
    app.setLoginItemSettings({ openAtLogin: next.openAtLogin, args: ['--hidden'] })
    await store.save()
    announce()
  })
  handle('release', (id: unknown) => engine.release(known(id).id))
  handle('open-folder', (id: unknown) => shell.openPath(known(id).id))
  handle('open-web', (id: unknown, page?: { commit?: unknown; pr?: unknown }) => {
    const { webUrl } = known(id)
    if (!webUrl) return
    const commit = typeof page?.commit === 'string' && /^[0-9a-f]{7,64}$/.test(page.commit) ? page.commit : null
    const pr = typeof page?.pr === 'string' && /^\d+$/.test(page.pr) ? page.pr : null
    const gitlab = new URL(webUrl).hostname.includes('gitlab')
    const path = pr ? (gitlab ? `/-/merge_requests/${pr}` : `/pull/${pr}`) : commit ? (gitlab ? `/-/commit/${commit}` : `/commit/${commit}`) : ''
    return shell.openExternal(webUrl + path)
  })
  handle('copy', (text: unknown) => typeof text === 'string' && clipboard.writeText(text))
  handle('test-reminder', () => {
    const text = reminderText(engine.state().attention)
    return notify(text?.title ?? 'Reminders work', text?.body ?? 'Nothing needs you right now.', null)
  })
}
