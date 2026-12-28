// Draws the app and tray icons. Run with: npx electron scripts/icons.mjs
import { writeFileSync } from 'node:fs'
import { app, BrowserWindow } from 'electron'

// The logo is a G drawn as one line of work that ends at a commit.
const mark = (line, dot, width = 11) => `
  <path d="M71.5 30.5 A29 29 0 1 0 79 50 H56" fill="none" stroke="${line}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round"/>
  <circle cx="52" cy="50" r="10.5" fill="${dot}"/>`
const svg = (size, view, body) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="${view}">${body}</svg>`
const tile = `<rect width="100" height="100" rx="23" fill="#10222e"/>${mark('#ffd32a', '#fff')}`
// Mac icons leave an empty edge around the tile, so it matches the others in the Dock.
const macTile = `<g transform="translate(50 50) scale(0.82) translate(-50 -50)">${tile}</g>`

const jobs = [
  ['build/icon.png', 1024, svg(1024, '0 0 100 100', macTile)],
  ['build/icon-windows.png', 512, svg(512, '0 0 100 100', tile)],
  ['resources/icon.png', 256, svg(256, '0 0 100 100', tile)],
  ['resources/tray.png', 32, svg(32, '0 0 100 100', tile)],
  ['resources/trayTemplate.png', 18, svg(18, '12 12 76 76', mark('#000', '#000', 12))],
  ['resources/trayTemplate@2x.png', 36, svg(36, '12 12 76 76', mark('#000', '#000', 12))]
]

app.commandLine.appendSwitch('force-device-scale-factor', '1')
app.on('window-all-closed', () => {})
// Electron only becomes ready after this file has loaded, so nothing here may wait at the top level.
app.whenReady().then(draw).catch((e) => { console.error(e); app.exit(1) })

async function draw() {
  for (const [file, size, image] of jobs) {
    const w = new BrowserWindow({ width: size, height: size, useContentSize: true, show: false, frame: false, transparent: true, webPreferences: { offscreen: true } })
    const html = `<style>html,body{margin:0;background:transparent;overflow:hidden}svg{display:block}</style>${image}`
    await w.loadURL(`data:text/html,${encodeURIComponent(html)}`)
    // Drawn on a canvas inside the page, so the size is exact whatever the screen is.
    const data = await w.webContents.executeJavaScript(`new Promise((done, fail) => {
      const i = new Image(); i.onerror = fail
      i.onload = () => { const c = document.createElement('canvas'); c.width = c.height = ${size}; c.getContext('2d').drawImage(i, 0, 0, ${size}, ${size}); done(c.toDataURL('image/png')) }
      i.src = 'data:image/svg+xml,' + encodeURIComponent(${JSON.stringify(image)})
    })`)
    writeFileSync(file, Buffer.from(data.split(',')[1], 'base64'))
    w.destroy()
  }
  app.quit()
}
